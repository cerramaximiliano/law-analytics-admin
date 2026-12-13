import { useCallback, useEffect, useState } from "react";
import {
	Alert,
	Box,
	Button,
	Checkbox,
	Chip,
	CircularProgress,
	Dialog,
	DialogActions,
	DialogContent,
	DialogContentText,
	DialogTitle,
	FormControlLabel,
	IconButton,
	MenuItem,
	Stack,
	Switch,
	Table,
	TableBody,
	TableCell,
	TableContainer,
	TableHead,
	TableRow,
	TextField,
	Tooltip,
	Typography,
} from "@mui/material";
import { AddCircle, Folder2, Key, Pause, Play, Refresh, Refresh2, Trash } from "iconsax-react";
import { enqueueSnackbar } from "notistack";
import MainCard from "components/MainCard";
import ansesCredentialsService, { AnsesCredential, AnsesFolderOption } from "api/ansesCredentials";

const FORM_VACIO = { userEmail: "", folderId: "", cuil: "", clave: "", etiqueta: "", frecuenciaDias: 7 as 7 | 15, consentimiento: false };

const MOTIVOS: Record<string, string> = {
	clave_rechazada: "ANSES rechazó la clave",
	segundo_factor: "ANSES pidió un código adicional",
	bloqueo_antibot: "El portal bloqueó el ingreso automático",
	sin_sitekey: "No se encontró el captcha del ingreso",
	portal: "El portal no respondió",
	desconocido: "Error sin clasificar",
	pausada: "Pausada",
	seguimiento_apagado: "Seguimiento automático apagado",
};

const fecha = (v?: string | null) => (v ? new Date(v).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" }) : "—");
const mensajeError = (e: any, porDefecto: string) => e?.response?.data?.message || porDefecto;

// Selector de carpeta: lista las de la cuenta; las que ya tienen credencial no se pueden elegir.
function SelectorCarpeta(props: {
	carpetas: AnsesFolderOption[];
	value: string;
	onChange: (id: string) => void;
	disabled?: boolean;
	actual?: string | null;
}) {
	const { carpetas, value, onChange, disabled, actual } = props;
	return (
		<TextField
			select
			fullWidth
			required
			label="Carpeta"
			value={value}
			onChange={(e) => onChange(e.target.value)}
			disabled={disabled || carpetas.length === 0}
			helperText="Cada carpeta admite una sola credencial de Mi ANSES"
		>
			{carpetas.map((f) => (
				<MenuItem key={f._id} value={f._id} disabled={f.tieneCredencial && f._id !== actual}>
					{f.folderName}
					{f.archived ? " (archivada)" : ""}
					{f.tieneCredencial && f._id !== actual ? " — ya tiene credencial" : ""}
				</MenuItem>
			))}
		</TextField>
	);
}

function estadoChip(c: AnsesCredential) {
	if (!c.enabled) return <Chip size="small" label="Pausada" />;
	if (c.syncStatus === "syncing") return <Chip size="small" color="info" label="Leyendo…" />;
	if (c.syncStatus === "error") {
		return (
			<Tooltip title={c.lastError?.message || ""}>
				<Chip size="small" color="error" label={MOTIVOS[c.statusReason || "desconocido"] || "Error"} />
			</Tooltip>
		);
	}
	if (c.statusReason === "ok") return <Chip size="small" color="success" label="Al día" />;
	return <Chip size="small" color="warning" label="Sin leer todavía" />;
}

function proximaTexto(c: AnsesCredential) {
	const p = c.proxima || {};
	if (p.motivo) return MOTIVOS[p.motivo] || p.motivo;
	const tipo = p.tipo === "alta" ? "Primera lectura" : p.tipo === "reconsulta" ? "Lectura completa" : "Seguimiento";
	return p.cuando === "proxima_pasada" ? `${tipo}: próxima pasada` : `${tipo}: ${fecha(p.cuando)}`;
}

const CredencialesANSES = () => {
	const [items, setItems] = useState<AnsesCredential[]>([]);
	const [loading, setLoading] = useState(true);
	const [createOpen, setCreateOpen] = useState(false);
	const [form, setForm] = useState(FORM_VACIO);
	const [saving, setSaving] = useState(false);
	const [claveDialog, setClaveDialog] = useState<{ cred: AnsesCredential | null; clave: string }>({ cred: null, clave: "" });
	const [deleteCred, setDeleteCred] = useState<AnsesCredential | null>(null);
	const [busyId, setBusyId] = useState<string | null>(null);
	const [carpetas, setCarpetas] = useState<AnsesFolderOption[]>([]);
	const [buscandoCarpetas, setBuscandoCarpetas] = useState(false);
	const [carpetaDialog, setCarpetaDialog] = useState<{ cred: AnsesCredential | null; folderId: string }>({ cred: null, folderId: "" });

	// Trae las carpetas de una cuenta para el alta o para asignarle carpeta a una credencial.
	const buscarCarpetas = async (userEmail: string) => {
		if (!userEmail.trim()) return;
		setBuscandoCarpetas(true);
		try {
			const r = await ansesCredentialsService.folders(userEmail.trim());
			setCarpetas(r.data || []);
			if (!r.data?.length) enqueueSnackbar("Esa cuenta no tiene carpetas", { variant: "warning" });
		} catch (e) {
			setCarpetas([]);
			enqueueSnackbar(mensajeError(e, "No se pudieron cargar las carpetas"), { variant: "error" });
		} finally {
			setBuscandoCarpetas(false);
		}
	};

	const cargar = useCallback(async () => {
		setLoading(true);
		try {
			const r = await ansesCredentialsService.list({ limit: 100 });
			setItems(r.data || []);
		} catch (e) {
			enqueueSnackbar(mensajeError(e, "No se pudieron cargar las credenciales de ANSES"), { variant: "error" });
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		cargar();
	}, [cargar]);

	// Ejecuta una acción sobre una fila y reemplaza la fila con la respuesta.
	const accion = async (id: string, fn: () => Promise<{ message: string; data?: AnsesCredential }>) => {
		setBusyId(id);
		try {
			const r = await fn();
			if (r.data) setItems((prev) => prev.map((c) => (c._id === id ? (r.data as AnsesCredential) : c)));
			enqueueSnackbar(r.message, { variant: "success" });
			return true;
		} catch (e) {
			enqueueSnackbar(mensajeError(e, "No se pudo completar la acción"), { variant: "error" });
			return false;
		} finally {
			setBusyId(null);
		}
	};

	const crear = async () => {
		setSaving(true);
		try {
			const r = await ansesCredentialsService.create(form);
			enqueueSnackbar(r.message, { variant: "success" });
			setCreateOpen(false);
			setForm(FORM_VACIO);
			setCarpetas([]);
			cargar();
		} catch (e) {
			enqueueSnackbar(mensajeError(e, "No se pudo guardar la credencial"), { variant: "error" });
		} finally {
			setSaving(false);
		}
	};

	const cerrarCrear = () => {
		if (saving) return;
		setCreateOpen(false);
		setForm(FORM_VACIO);
		setCarpetas([]);
	};

	const formIncompleto =
		!form.userEmail.trim() || !form.folderId || form.cuil.replace(/\D/g, "").length !== 11 || !form.clave.trim() || !form.consentimiento;

	return (
		<MainCard
			title="Credenciales de Mi ANSES"
			secondary={
				<Stack direction="row" spacing={1}>
					<Tooltip title="Actualizar">
						<IconButton onClick={cargar} disabled={loading} aria-label="Actualizar">
							<Refresh size={18} />
						</IconButton>
					</Tooltip>
					<Button
						variant="contained"
						startIcon={<AddCircle size={18} />}
						onClick={() => setCreateOpen(true)}
						sx={{ textTransform: "none" }}
					>
						Nueva credencial
					</Button>
				</Stack>
			}
		>
			<Alert severity="info" sx={{ mb: 2 }}>
				Cada fila es la Clave de la Seguridad Social de un cliente de un estudio. El CUIL y la clave se guardan cifrados y no se muestran.
				La primera lectura es completa; después el worker revisa solo el estado de los expedientes cada 7 o 15 días, y la lectura completa
				se repite solo a pedido.
			</Alert>

			{loading ? (
				<Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
					<CircularProgress />
				</Box>
			) : items.length === 0 ? (
				<Typography color="text.secondary" sx={{ py: 4, textAlign: "center" }}>
					Todavía no hay credenciales cargadas.
				</Typography>
			) : (
				<TableContainer>
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Cliente</TableCell>
								<TableCell>Cuenta del estudio</TableCell>
								<TableCell>Estado</TableCell>
								<TableCell>Última lectura</TableCell>
								<TableCell>Próxima</TableCell>
								<TableCell>Leído</TableCell>
								<TableCell>Seguimiento</TableCell>
								<TableCell align="right">Acciones</TableCell>
							</TableRow>
						</TableHead>
						<TableBody>
							{items.map((c) => {
								const busy = busyId === c._id;
								return (
									<TableRow key={c._id} hover>
										<TableCell>
											<Typography variant="subtitle2">{c.etiqueta || "Sin etiqueta"}</Typography>
											<Typography variant="caption" color="text.secondary">
												CUIL {c.cuilMasked}
											</Typography>
											<Typography variant="caption" component="div" color={c.folderId ? "text.secondary" : "warning.main"}>
												{c.folderId ? `Carpeta: ${c.folderName || "sin nombre"}` : "Sin carpeta asignada"}
											</Typography>
										</TableCell>
										<TableCell>
											<Typography variant="body2">{c.userName}</Typography>
											<Typography variant="caption" color="text.secondary">
												{c.userEmail}
											</Typography>
										</TableCell>
										<TableCell>{estadoChip(c)}</TableCell>
										<TableCell>{fecha(c.lastSync)}</TableCell>
										<TableCell>
											<Typography variant="body2">{proximaTexto(c)}</Typography>
										</TableCell>
										<TableCell>
											{c.resumen ? (
												<Typography variant="caption" component="div" sx={{ whiteSpace: "nowrap" }}>
													{c.resumen.expedientesEnCurso} en curso · {c.resumen.expedientesCerrados} cerrados
													<br />
													{c.resumen.periodosHistoriaLaboral} períodos · {c.resumen.prestaciones} prestaciones · {c.resumen.archivos}{" "}
													archivos
												</Typography>
											) : (
												"—"
											)}
										</TableCell>
										<TableCell>
											<Stack direction="row" alignItems="center" spacing={0.5}>
												<Switch
													size="small"
													checked={c.seguimientoAuto}
													disabled={busy}
													onChange={(e) =>
														accion(c._id, () => ansesCredentialsService.update(c._id, { seguimientoAuto: e.target.checked }))
													}
													inputProps={{ "aria-label": "Seguimiento automático" }}
												/>
												<TextField
													select
													size="small"
													value={c.frecuenciaDias}
													disabled={busy || !c.seguimientoAuto}
													onChange={(e) =>
														accion(c._id, () => ansesCredentialsService.update(c._id, { frecuenciaDias: Number(e.target.value) as 7 | 15 }))
													}
													sx={{ minWidth: 118 }}
												>
													<MenuItem value={7}>Cada 7 días</MenuItem>
													<MenuItem value={15}>Cada 15 días</MenuItem>
												</TextField>
											</Stack>
										</TableCell>
										<TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
											<Tooltip title="Pedir lectura completa">
												<span>
													<IconButton
														size="small"
														disabled={busy || !c.enabled}
														onClick={() => accion(c._id, () => ansesCredentialsService.reconsulta(c._id))}
														aria-label="Pedir lectura completa"
													>
														<Refresh2 size={18} />
													</IconButton>
												</span>
											</Tooltip>
											<Tooltip title={c.folderId ? "Cambiar la carpeta" : "Asignar carpeta"}>
												<IconButton
													size="small"
													color={c.folderId ? "default" : "warning"}
													disabled={busy}
													onClick={() => {
														setCarpetas([]);
														setCarpetaDialog({ cred: c, folderId: c.folderId || "" });
														buscarCarpetas(c.userEmail);
													}}
													aria-label={c.folderId ? "Cambiar la carpeta" : "Asignar carpeta"}
												>
													<Folder2 size={18} />
												</IconButton>
											</Tooltip>
											<Tooltip title="Actualizar la clave">
												<IconButton
													size="small"
													disabled={busy}
													onClick={() => setClaveDialog({ cred: c, clave: "" })}
													aria-label="Actualizar la clave"
												>
													<Key size={18} />
												</IconButton>
											</Tooltip>
											<Tooltip title={c.enabled ? "Pausar" : "Reanudar"}>
												<IconButton
													size="small"
													disabled={busy}
													onClick={() => accion(c._id, () => ansesCredentialsService.toggle(c._id))}
													aria-label={c.enabled ? "Pausar" : "Reanudar"}
												>
													{c.enabled ? <Pause size={18} /> : <Play size={18} />}
												</IconButton>
											</Tooltip>
											<Tooltip title="Eliminar">
												<IconButton size="small" color="error" disabled={busy} onClick={() => setDeleteCred(c)} aria-label="Eliminar">
													<Trash size={18} />
												</IconButton>
											</Tooltip>
										</TableCell>
									</TableRow>
								);
							})}
						</TableBody>
					</Table>
				</TableContainer>
			)}

			{/* Alta */}
			<Dialog open={createOpen} onClose={cerrarCrear} maxWidth="sm" fullWidth>
				<DialogTitle>Nueva credencial de Mi ANSES</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						<TextField
							fullWidth
							label="Cuenta del estudio (email)"
							value={form.userEmail}
							onChange={(e) => {
								setForm({ ...form, userEmail: e.target.value, folderId: "" });
								setCarpetas([]);
							}}
							onBlur={() => buscarCarpetas(form.userEmail)}
							disabled={saving}
							required
							autoComplete="off"
							helperText={buscandoCarpetas ? "Buscando carpetas…" : "Al salir del campo se cargan las carpetas de la cuenta"}
						/>
						<SelectorCarpeta
							carpetas={carpetas}
							value={form.folderId}
							onChange={(folderId) => setForm({ ...form, folderId })}
							disabled={saving || buscandoCarpetas}
						/>
						<TextField
							fullWidth
							label="Cliente (etiqueta)"
							placeholder="Nombre con el que el estudio identifica al cliente"
							value={form.etiqueta}
							onChange={(e) => setForm({ ...form, etiqueta: e.target.value })}
							disabled={saving}
							autoComplete="off"
						/>
						<TextField
							fullWidth
							label="CUIL del cliente"
							placeholder="11 dígitos"
							value={form.cuil}
							onChange={(e) => setForm({ ...form, cuil: e.target.value.replace(/[^\d-]/g, "").slice(0, 13) })}
							disabled={saving}
							required
							inputProps={{ inputMode: "numeric" }}
							autoComplete="off"
						/>
						<TextField
							fullWidth
							label="Clave de la Seguridad Social"
							type="password"
							value={form.clave}
							onChange={(e) => setForm({ ...form, clave: e.target.value })}
							disabled={saving}
							required
							autoComplete="new-password"
						/>
						<TextField
							select
							fullWidth
							label="Seguimiento de expedientes"
							value={form.frecuenciaDias}
							onChange={(e) => setForm({ ...form, frecuenciaDias: Number(e.target.value) as 7 | 15 })}
							disabled={saving}
						>
							<MenuItem value={7}>Cada 7 días</MenuItem>
							<MenuItem value={15}>Cada 15 días</MenuItem>
						</TextField>
						<FormControlLabel
							control={
								<Checkbox
									checked={form.consentimiento}
									onChange={(e) => setForm({ ...form, consentimiento: e.target.checked })}
									disabled={saving}
								/>
							}
							label="El titular autorizó al estudio a usar su clave para consultar Mi ANSES"
						/>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={cerrarCrear} disabled={saving} sx={{ textTransform: "none" }}>
						Cancelar
					</Button>
					<Button
						onClick={crear}
						variant="contained"
						disabled={saving || formIncompleto}
						startIcon={saving ? <CircularProgress size={16} /> : undefined}
						sx={{ textTransform: "none" }}
					>
						{saving ? "Guardando…" : "Guardar"}
					</Button>
				</DialogActions>
			</Dialog>

			{/* Carpeta */}
			<Dialog open={!!carpetaDialog.cred} onClose={() => setCarpetaDialog({ cred: null, folderId: "" })} maxWidth="xs" fullWidth>
				<DialogTitle>Carpeta de la credencial</DialogTitle>
				<DialogContent>
					<DialogContentText sx={{ mb: 2 }}>
						{carpetaDialog.cred?.etiqueta || "Cliente"} · CUIL {carpetaDialog.cred?.cuilMasked}. Carpetas de {carpetaDialog.cred?.userEmail}
						.
					</DialogContentText>
					{buscandoCarpetas ? (
						<CircularProgress size={22} />
					) : (
						<SelectorCarpeta
							carpetas={carpetas}
							value={carpetas.some((f) => f._id === carpetaDialog.folderId) ? carpetaDialog.folderId : ""}
							onChange={(folderId) => setCarpetaDialog({ ...carpetaDialog, folderId })}
							actual={carpetaDialog.cred?.folderId}
						/>
					)}
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setCarpetaDialog({ cred: null, folderId: "" })} sx={{ textTransform: "none" }}>
						Cancelar
					</Button>
					<Button
						variant="contained"
						disabled={
							!carpetaDialog.folderId || carpetaDialog.folderId === carpetaDialog.cred?.folderId || busyId === carpetaDialog.cred?._id
						}
						sx={{ textTransform: "none" }}
						onClick={async () => {
							const { cred, folderId } = carpetaDialog;
							if (!cred) return;
							if (await accion(cred._id, () => ansesCredentialsService.updateCarpeta(cred._id, folderId)))
								setCarpetaDialog({ cred: null, folderId: "" });
						}}
					>
						Guardar
					</Button>
				</DialogActions>
			</Dialog>

			{/* Actualizar clave */}
			<Dialog open={!!claveDialog.cred} onClose={() => setClaveDialog({ cred: null, clave: "" })} maxWidth="xs" fullWidth>
				<DialogTitle>Actualizar la clave</DialogTitle>
				<DialogContent>
					<DialogContentText sx={{ mb: 2 }}>
						{claveDialog.cred?.etiqueta || "Cliente"} · CUIL {claveDialog.cred?.cuilMasked}. El worker reintenta el ingreso en su próxima
						pasada.
					</DialogContentText>
					<TextField
						fullWidth
						label="Nueva Clave de la Seguridad Social"
						type="password"
						value={claveDialog.clave}
						onChange={(e) => setClaveDialog({ ...claveDialog, clave: e.target.value })}
						autoComplete="new-password"
					/>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setClaveDialog({ cred: null, clave: "" })} sx={{ textTransform: "none" }}>
						Cancelar
					</Button>
					<Button
						variant="contained"
						disabled={!claveDialog.clave.trim() || busyId === claveDialog.cred?._id}
						sx={{ textTransform: "none" }}
						onClick={async () => {
							const { cred, clave } = claveDialog;
							if (!cred) return;
							if (await accion(cred._id, () => ansesCredentialsService.updateClave(cred._id, clave)))
								setClaveDialog({ cred: null, clave: "" });
						}}
					>
						Guardar
					</Button>
				</DialogActions>
			</Dialog>

			{/* Eliminar */}
			<Dialog open={!!deleteCred} onClose={() => setDeleteCred(null)} maxWidth="xs" fullWidth>
				<DialogTitle>Eliminar credencial</DialogTitle>
				<DialogContent>
					<DialogContentText>
						Se borra la clave de {deleteCred?.etiqueta || "este cliente"} (CUIL {deleteCred?.cuilMasked}) y todo lo leído de Mi ANSES. No se
						puede deshacer.
					</DialogContentText>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setDeleteCred(null)} sx={{ textTransform: "none" }}>
						Cancelar
					</Button>
					<Button
						color="error"
						variant="contained"
						sx={{ textTransform: "none" }}
						disabled={busyId === deleteCred?._id}
						onClick={async () => {
							if (!deleteCred) return;
							const id = deleteCred._id;
							setBusyId(id);
							try {
								const r = await ansesCredentialsService.remove(id);
								setItems((prev) => prev.filter((c) => c._id !== id));
								enqueueSnackbar(r.message, { variant: "success" });
								setDeleteCred(null);
							} catch (e) {
								enqueueSnackbar(mensajeError(e, "No se pudo eliminar"), { variant: "error" });
							} finally {
								setBusyId(null);
							}
						}}
					>
						Eliminar
					</Button>
				</DialogActions>
			</Dialog>
		</MainCard>
	);
};

export default CredencialesANSES;
