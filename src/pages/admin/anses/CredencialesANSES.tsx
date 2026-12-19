import { useCallback, useEffect, useState } from "react";
import {
	Alert,
	Autocomplete,
	Box,
	Button,
	Checkbox,
	Chip,
	CircularProgress,
	Dialog,
	Divider,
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
import { AddCircle, Chart, Folder2, Key, Pause, Play, Refresh, Refresh2, Setting2, ShoppingCart, Trash } from "iconsax-react";
import { enqueueSnackbar } from "notistack";
import MainCard from "components/MainCard";
import ansesCredentialsService, {
	AnsesAvisosConfig,
	AnsesCredential,
	AnsesFolderOption,
	AnsesWorkerConfig,
	PackContenido,
	PackUsoCuenta,
} from "api/ansesCredentials";

/** Deja solo números (hasta 11) y los muestra como XX-XXXXXXXX-X mientras se escribe. */
const formatearCuil = (v: string) => {
	const d = v.replace(/\D/g, "").slice(0, 11);
	if (d.length <= 2) return d;
	if (d.length <= 10) return `${d.slice(0, 2)}-${d.slice(2)}`;
	return `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}`;
};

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

// Buscador de carpeta: busca por nombre entre las carpetas de la cuenta (el hub devuelve hasta 50 por búsqueda).
// Las que ya tienen credencial no se pueden elegir.
function SelectorCarpeta(props: {
	userEmail: string;
	value: string;
	onChange: (id: string) => void;
	disabled?: boolean;
	actual?: string | null;
}) {
	const { userEmail, value, onChange, disabled, actual } = props;
	const [opciones, setOpciones] = useState<AnsesFolderOption[]>([]);
	const [texto, setTexto] = useState("");
	const [elegida, setElegida] = useState<AnsesFolderOption | null>(null);
	const [cargando, setCargando] = useState(false);
	const [error, setError] = useState("");
	const email = userEmail.trim();
	const emailValido = /.+@.+\..+/.test(email);

	useEffect(() => {
		if (!value) setElegida(null);
	}, [value]);

	useEffect(() => {
		setError("");
		if (!emailValido) {
			setOpciones([]);
			return;
		}
		let vigente = true;
		const t = setTimeout(async () => {
			setCargando(true);
			try {
				const r = await ansesCredentialsService.folders(email, texto.trim() || undefined);
				if (vigente) setOpciones(r.data || []);
			} catch (e) {
				if (!vigente) return;
				setOpciones([]);
				setError(mensajeError(e, "No se pudieron buscar las carpetas"));
			} finally {
				if (vigente) setCargando(false);
			}
		}, 300);
		return () => {
			vigente = false;
			clearTimeout(t);
		};
	}, [email, emailValido, texto]);

	return (
		<Autocomplete
			fullWidth
			options={opciones}
			value={elegida}
			loading={cargando}
			disabled={disabled || !emailValido}
			filterOptions={(x) => x}
			getOptionLabel={(f) => f.folderName}
			isOptionEqualToValue={(a, b) => a._id === b._id}
			getOptionDisabled={(f) => f.tieneCredencial && f._id !== actual}
			noOptionsText={texto.trim() ? "Ninguna carpeta con ese nombre" : "Esa cuenta no tiene carpetas"}
			loadingText="Buscando carpetas…"
			onInputChange={(_, v, motivo) => motivo === "input" && setTexto(v)}
			onChange={(_, f) => {
				setElegida(f);
				onChange(f ? f._id : "");
			}}
			renderOption={(p, f) => (
				<li {...p} key={f._id}>
					{f.folderName}
					{f.archived ? " (archivada)" : ""}
					{f.tieneCredencial && f._id !== actual ? " — ya tiene credencial" : ""}
				</li>
			)}
			renderInput={(params) => (
				<TextField
					{...params}
					required
					label="Carpeta"
					placeholder="Escribí parte del nombre de la carpeta"
					error={!!error}
					helperText={
						error ||
						(emailValido
							? "Buscá por nombre. Cada carpeta admite una sola credencial de Mi ANSES"
							: "Primero indicá el correo de la cuenta del estudio")
					}
				/>
			)}
		/>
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

const AVISOS_TIPOS: { campo: "novedades" | "primeraLectura" | "claveRechazada"; titulo: string; detalle: string }[] = [
	{
		campo: "novedades",
		titulo: "Novedades de una lectura",
		detalle: "Expediente nuevo, resuelto o con cambio de estado, y beneficio nuevo. Un correo por carpeta y por lectura.",
	},
	{ campo: "primeraLectura", titulo: "Primera lectura lista", detalle: "Una vez, cuando termina la primera lectura completa." },
	{
		campo: "claveRechazada",
		titulo: "Clave rechazada o código adicional",
		detalle: "Al titular de la carpeta, a los administradores del equipo y a quien vinculó la clave.",
	},
];

// Texto de la oferta del Pack Previsional: lo que muestran las tarjetas del pack en /plans y en la suscripción.
// Solo es texto: qué habilita el pack lo decide el hub (previsionalPackService). Rige al instante.
const dia = (v: string | null | undefined) =>
	v
		? new Date(v).toLocaleDateString("es-AR", {
				day: "2-digit",
				month: "2-digit",
				year: "numeric",
				timeZone: "America/Argentina/Buenos_Aires",
		  })
		: "—";

// Uso del Pack Previsional por cuenta: bloques, clientes de Mi ANSES y casos del período en curso.
function PackUsoDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
	const [cuentas, setCuentas] = useState<PackUsoCuenta[] | null>(null);
	const [cupos, setCupos] = useState<{ clientesPorBloque: number; casosPorBloque: number; guardadosPorBloque: number } | null>(null);

	useEffect(() => {
		if (!open) return;
		setCuentas(null);
		ansesCredentialsService
			.getPackUso()
			.then((r) => {
				setCuentas(r.data.cuentas);
				setCupos(r.data.cupos);
			})
			.catch((e) => {
				enqueueSnackbar(mensajeError(e, "No se pudo leer el uso del pack"), { variant: "error" });
				onClose();
			});
	}, [open, onClose]);

	return (
		<Dialog open={open} onClose={onClose} maxWidth="lg" fullWidth>
			<DialogTitle>Uso del Pack Previsional</DialogTitle>
			<DialogContent>
				{!cuentas ? (
					<Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
						<CircularProgress size={28} />
					</Box>
				) : (
					<Stack spacing={2} data-testid="pack-uso">
						{cupos && (
							<Typography variant="body2" color="text.secondary">
								Cada bloque: {cupos.clientesPorBloque} clientes de Mi ANSES, {cupos.casosPorBloque} casos calculados por mes y{" "}
								{cupos.guardadosPorBloque} cálculos guardados más. El mes de cada cuenta empieza el día en que contrató el pack.
							</Typography>
						)}
						{cuentas.length === 0 ? (
							<Alert severity="info">Ninguna cuenta tiene el pack, comprado ni habilitado.</Alert>
						) : (
							<TableContainer>
								<Table size="small">
									<TableHead>
										<TableRow>
											<TableCell>Cuenta</TableCell>
											<TableCell align="right">Bloques</TableCell>
											<TableCell>Desde</TableCell>
											<TableCell align="right">Clientes de Mi ANSES</TableCell>
											<TableCell align="right">Casos del período</TableCell>
											<TableCell>Período</TableCell>
											<TableCell align="right">Guardados extra</TableCell>
										</TableRow>
									</TableHead>
									<TableBody>
										{cuentas.map((c) => (
											<TableRow key={c.userId} data-testid="pack-uso-fila">
												<TableCell>
													<Typography variant="body2">{c.email || c.userId}</Typography>
													{!c.activo && <Chip size="small" label="Sin pack activo" sx={{ mt: 0.5 }} />}
												</TableCell>
												<TableCell align="right">
													{c.bloques.total}
													{c.bloques.otorgados > 0 && (
														<Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
															{c.bloques.comprados} comprados · {c.bloques.otorgados} habilitados
														</Typography>
													)}
												</TableCell>
												<TableCell>{dia(c.desde)}</TableCell>
												<TableCell align="right">
													{c.clientes.usados} de {c.clientes.maximo}
												</TableCell>
												<TableCell align="right">{c.casos ? `${c.casos.usados} de ${c.casos.limite}` : "—"}</TableCell>
												<TableCell>{c.casos ? `${dia(c.casos.desde)} al ${dia(c.casos.renuevaEl)}` : "—"}</TableCell>
												<TableCell align="right">{c.guardadosExtra}</TableCell>
											</TableRow>
										))}
									</TableBody>
								</Table>
							</TableContainer>
						)}
					</Stack>
				)}
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose} sx={{ textTransform: "none" }}>
					Cerrar
				</Button>
			</DialogActions>
		</Dialog>
	);
}

function PackContenidoDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
	const [actual, setActual] = useState<PackContenido | null>(null);
	const [subtitulo, setSubtitulo] = useState("");
	const [descripcion, setDescripcion] = useState("");
	const [incluye, setIncluye] = useState("");
	const [saving, setSaving] = useState(false);

	const cargarEn = (c: PackContenido) => {
		setActual(c);
		setSubtitulo(c.subtitulo || "");
		setDescripcion(c.descripcion || "");
		setIncluye((c.incluye || []).join("\n"));
	};

	useEffect(() => {
		if (!open) return;
		setActual(null);
		ansesCredentialsService
			.getPackContenido()
			.then((r) => cargarEn(r.data))
			.catch((e) => {
				enqueueSnackbar(mensajeError(e, "No se pudo leer el contenido del pack"), { variant: "error" });
				onClose();
			});
	}, [open, onClose]);

	const lim = actual?.limites;
	const renglones = incluye
		.split("\n")
		.map((r) => r.trim())
		.filter(Boolean);
	const errores = {
		subtitulo: !subtitulo.trim()
			? "No puede quedar vacío"
			: lim && subtitulo.trim().length > lim.subtitulo
			? `Hasta ${lim.subtitulo} caracteres`
			: "",
		descripcion: !descripcion.trim()
			? "No puede quedar vacía"
			: lim && descripcion.trim().length > lim.descripcion
			? `Hasta ${lim.descripcion} caracteres`
			: "",
		incluye:
			renglones.length === 0
				? "Al menos un renglón"
				: lim && renglones.length > lim.renglones
				? `Hasta ${lim.renglones} renglones`
				: lim && renglones.some((r) => r.length > lim.renglon)
				? `Cada renglón hasta ${lim.renglon} caracteres`
				: "",
	};
	const valido = !errores.subtitulo && !errores.descripcion && !errores.incluye;
	const sinCambios =
		!!actual &&
		subtitulo.trim() === actual.subtitulo &&
		descripcion.trim() === actual.descripcion &&
		JSON.stringify(renglones) === JSON.stringify(actual.incluye);

	const guardar = async () => {
		setSaving(true);
		try {
			const r = await ansesCredentialsService.updatePackContenido({
				subtitulo: subtitulo.trim(),
				descripcion: descripcion.trim(),
				incluye: renglones,
			});
			enqueueSnackbar(r.message || "Contenido del pack guardado", { variant: "success" });
			cargarEn(r.data);
			onClose();
		} catch (e) {
			enqueueSnackbar(mensajeError(e, "No se pudo guardar el contenido del pack"), { variant: "error" });
		} finally {
			setSaving(false);
		}
	};

	return (
		<Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth>
			<DialogTitle>Oferta del Pack Previsional</DialogTitle>
			<DialogContent>
				{!actual ? (
					<Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
						<CircularProgress />
					</Box>
				) : (
					<Stack spacing={2} sx={{ mt: 1 }} data-testid="pack-contenido">
						<Typography variant="caption" color="text.secondary">
							Es el texto de la tarjeta del pack en la página de planes y en Suscripción. Qué habilita el pack no cambia desde acá. Rige al
							instante.
						</Typography>
						<TextField
							label="Subtítulo"
							size="small"
							fullWidth
							value={subtitulo}
							onChange={(e) => setSubtitulo(e.target.value)}
							error={!!errores.subtitulo}
							helperText={errores.subtitulo || " "}
						/>
						<TextField
							label="Descripción"
							size="small"
							fullWidth
							multiline
							minRows={2}
							value={descripcion}
							onChange={(e) => setDescripcion(e.target.value)}
							error={!!errores.descripcion}
							helperText={errores.descripcion || "Resumen del pack (se usa donde no entra la lista)."}
						/>
						<TextField
							label="Qué incluye (un renglón por línea)"
							size="small"
							fullWidth
							multiline
							minRows={5}
							value={incluye}
							onChange={(e) => setIncluye(e.target.value)}
							error={!!errores.incluye}
							helperText={errores.incluye || `${renglones.length} renglón${renglones.length === 1 ? "" : "es"}, en este orden.`}
							inputProps={{ "data-testid": "pack-contenido-incluye" }}
						/>
						{actual.porDefecto && (
							<Box>
								<Button
									size="small"
									sx={{ textTransform: "none" }}
									onClick={() => {
										setSubtitulo(actual.porDefecto!.subtitulo);
										setDescripcion(actual.porDefecto!.descripcion);
										setIncluye(actual.porDefecto!.incluye.join("\n"));
									}}
								>
									Volver al texto original
								</Button>
							</Box>
						)}
						<Typography variant="caption" color="text.secondary">
							{actual.editado && actual.updatedAt
								? `Último cambio: ${fecha(actual.updatedAt)}${actual.updatedBy ? ` (${actual.updatedBy})` : ""}.`
								: "Sin cambios: se muestra el texto original."}
						</Typography>
					</Stack>
				)}
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose} disabled={saving}>
					Cancelar
				</Button>
				<Button variant="contained" onClick={guardar} disabled={!actual || !valido || sinCambios || saving}>
					{saving ? <CircularProgress size={18} /> : "Guardar"}
				</Button>
			</DialogActions>
		</Dialog>
	);
}

// Configuración del worker: avisos por correo y exigencia del Pack Previsional. Se guarda en la base y rige desde la lectura siguiente.
const RITMO_FABRICA = { separacionSeg: 60, frenoFallos: 2, frenoMinutos: 45 };

function ConfigAvisosDialog({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (c: AnsesWorkerConfig) => void }) {
	const [config, setConfig] = useState<AnsesWorkerConfig | null>(null);
	const [form, setForm] = useState<AnsesAvisosConfig | null>(null);
	const [exigirPack, setExigirPack] = useState(false);
	const [cupos, setCupos] = useState({ clientesPorBloque: "10", casosPorBloque: "30", guardadosPorBloque: "10" });
	const [venta, setVenta] = useState(false);
	const [inmediatas, setInmediatas] = useState(true);
	const [ritmo, setRitmo] = useState({ separacionSeg: "60", frenoFallos: "2", frenoMinutos: "45" });
	const [proxy, setProxy] = useState({ enabled: false, volverADirecto: true });
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		if (!open) return;
		setConfig(null);
		setForm(null);
		ansesCredentialsService
			.getConfig()
			.then((r) => {
				setConfig(r.data);
				setForm(r.data.avisos);
				setExigirPack(r.data.pack.exigir);
				setCupos({
					clientesPorBloque: String(r.data.pack.clientesPorBloque ?? 10),
					casosPorBloque: String(r.data.pack.casosPorBloque ?? 30),
					guardadosPorBloque: String(r.data.pack.guardadosPorBloque ?? 10),
				});
				setVenta(r.data.pack.venta === true);
				setInmediatas(r.data.lecturas?.inmediatas !== false);
				const rt = r.data.ritmo || RITMO_FABRICA;
				setRitmo({ separacionSeg: String(rt.separacionSeg), frenoFallos: String(rt.frenoFallos), frenoMinutos: String(rt.frenoMinutos) });
				setProxy({ enabled: !!r.data.proxy?.enabled, volverADirecto: r.data.proxy?.volverADirecto !== false });
			})
			.catch((e) => {
				enqueueSnackbar(mensajeError(e, "No se pudo leer la configuración"), { variant: "error" });
				onClose();
			});
	}, [open, onClose]);

	const ritmoNum = {
		separacionSeg: Number(ritmo.separacionSeg),
		frenoFallos: Number(ritmo.frenoFallos),
		frenoMinutos: Number(ritmo.frenoMinutos),
	};
	const entero = (v: string, min: number, max: number) => /^\d+$/.test(v.trim()) && Number(v) >= min && Number(v) <= max;
	const ritmoValido = entero(ritmo.separacionSeg, 0, 3600) && entero(ritmo.frenoFallos, 0, 20) && entero(ritmo.frenoMinutos, 1, 1440);
	const cuposNum = {
		clientesPorBloque: Number(cupos.clientesPorBloque),
		casosPorBloque: Number(cupos.casosPorBloque),
		guardadosPorBloque: Number(cupos.guardadosPorBloque),
	};
	const cuposValidos =
		entero(cupos.clientesPorBloque, 1, 200) && entero(cupos.casosPorBloque, 1, 1000) && entero(cupos.guardadosPorBloque, 0, 1000);
	const cuposSinCambios =
		!!config &&
		cuposNum.clientesPorBloque === (config.pack.clientesPorBloque ?? 10) &&
		cuposNum.casosPorBloque === (config.pack.casosPorBloque ?? 30) &&
		cuposNum.guardadosPorBloque === (config.pack.guardadosPorBloque ?? 10);
	const ingresos = config?.ingresos;
	const urlValida = !!form && /^https?:\/\/\S+$/.test(form.frontBaseUrl.trim());
	const sinCambios =
		!!form &&
		!!config &&
		JSON.stringify(form) === JSON.stringify(config.avisos) &&
		exigirPack === config.pack.exigir &&
		cuposSinCambios &&
		venta === (config.pack.venta === true) &&
		inmediatas === (config.lecturas?.inmediatas !== false) &&
		JSON.stringify(ritmoNum) === JSON.stringify(config.ritmo || RITMO_FABRICA) &&
		proxy.enabled === !!config.proxy?.enabled &&
		proxy.volverADirecto === (config.proxy?.volverADirecto !== false);
	const sinPack = config?.pack.sinPack;

	const guardar = async () => {
		if (!form) return;
		setSaving(true);
		try {
			const r = await ansesCredentialsService.updateConfig({
				avisos: form,
				// La venta se envía solo si cambió: es un interruptor de otra colección del hub.
				pack: venta === (config?.pack.venta === true) ? { exigir: exigirPack, ...cuposNum } : { exigir: exigirPack, ...cuposNum, venta },
				lecturas: { inmediatas },
				ritmo: ritmoNum,
				proxy,
			});
			enqueueSnackbar(r.message || "Configuración guardada", { variant: "success" });
			onSaved(r.data);
			onClose();
		} catch (e) {
			enqueueSnackbar(mensajeError(e, "No se pudo guardar la configuración"), { variant: "error" });
		} finally {
			setSaving(false);
		}
	};

	return (
		<Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth>
			<DialogTitle>Configuración de Mi ANSES</DialogTitle>
			<DialogContent>
				{!form ? (
					<Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
						<CircularProgress />
					</Box>
				) : (
					<Stack spacing={2} sx={{ mt: 1 }}>
						<Typography variant="subtitle2">Avisos por correo</Typography>
						<Alert severity={form.enabled ? "success" : "warning"}>
							<FormControlLabel
								control={<Switch checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />}
								label={form.enabled ? "Avisos encendidos" : "Avisos apagados: no sale ningún correo"}
							/>
						</Alert>
						{AVISOS_TIPOS.map((t) => (
							<Box key={t.campo}>
								<FormControlLabel
									control={
										<Switch
											checked={form[t.campo]}
											disabled={!form.enabled}
											onChange={(e) => setForm({ ...form, [t.campo]: e.target.checked })}
										/>
									}
									label={t.titulo}
								/>
								<Typography variant="caption" color="text.secondary" sx={{ display: "block", ml: 6 }}>
									{t.detalle}
								</Typography>
							</Box>
						))}
						<TextField
							label="Dirección del sitio para los enlaces"
							value={form.frontBaseUrl}
							onChange={(e) => setForm({ ...form, frontBaseUrl: e.target.value })}
							error={!urlValida}
							helperText={
								urlValida ? "El botón de cada correo lleva a la carpeta en este sitio." : "Tiene que empezar con http:// o https://"
							}
							size="small"
							fullWidth
						/>
						<Typography variant="caption" color="text.secondary">
							Solo reciben correo los usuarios activos con el correo habilitado, y solo por credenciales con carpeta vinculada. El recibo
							nuevo de cada mes no se avisa.
						</Typography>
						<Divider />
						<Typography variant="subtitle2">Lecturas</Typography>
						<Box>
							<FormControlLabel
								control={<Switch checked={inmediatas} onChange={(e) => setInmediatas(e.target.checked)} />}
								label="Primera lectura en el momento"
							/>
							<Typography variant="caption" color="text.secondary" sx={{ display: "block", ml: 6 }}>
								Encendido, el worker lee a los pocos minutos una clave recién vinculada y cada lectura completa pedida. Apagado, esperan a
								la pasada diaria. El seguimiento semanal o quincenal siempre sale en la pasada diaria.
							</Typography>
						</Box>
						<Divider />
						<Typography variant="subtitle2">Ritmo de ingresos a Mi ANSES</Typography>
						<Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
							<TextField
								label="Separación entre ingresos (seg)"
								size="small"
								fullWidth
								value={ritmo.separacionSeg}
								onChange={(e) => setRitmo({ ...ritmo, separacionSeg: e.target.value })}
								error={!entero(ritmo.separacionSeg, 0, 3600)}
								helperText="0 a 3600"
							/>
							<TextField
								label="Frenar tras fallos seguidos"
								size="small"
								fullWidth
								value={ritmo.frenoFallos}
								onChange={(e) => setRitmo({ ...ritmo, frenoFallos: e.target.value })}
								error={!entero(ritmo.frenoFallos, 0, 20)}
								helperText="0 = sin freno"
							/>
							<TextField
								label="Duración del freno (min)"
								size="small"
								fullWidth
								value={ritmo.frenoMinutos}
								onChange={(e) => setRitmo({ ...ritmo, frenoMinutos: e.target.value })}
								error={!entero(ritmo.frenoMinutos, 1, 1440)}
								helperText="1 a 1440"
							/>
						</Stack>
						<Typography variant="caption" color="text.secondary">
							Entre dos ingresos por la misma salida pasa al menos la separación. Si fallan seguidos sin que ANSES rechace la clave (captcha
							que no pasa, bloqueo), el worker deja de ingresar durante el freno. Cuentan por separado la IP del servidor y el proxy.
						</Typography>
						<Box>
							<FormControlLabel
								control={<Switch checked={proxy.enabled} onChange={(e) => setProxy({ ...proxy, enabled: e.target.checked })} />}
								label="Salir por el proxy residencial argentino (Bright Data)"
							/>
							<Typography variant="caption" color="text.secondary" sx={{ display: "block", ml: 6 }}>
								Encendido, cada lectura ingresa a Mi ANSES desde una IP residencial distinta en lugar de la IP del servidor. Se paga por
								tráfico en la cuenta de Bright Data.
							</Typography>
							<FormControlLabel
								sx={{ ml: 4 }}
								disabled={!proxy.enabled}
								control={
									<Switch
										size="small"
										checked={proxy.volverADirecto}
										onChange={(e) => setProxy({ ...proxy, volverADirecto: e.target.checked })}
									/>
								}
								label="Si el proxy no responde, usar la IP del servidor"
							/>
						</Box>
						{proxy.enabled && config?.proxy?.disponible === false && (
							<Alert severity="warning">
								El hub no ve las claves de Bright Data en su entorno. Si el worker tampoco las tiene, sale por la IP del servidor.
							</Alert>
						)}
						{ingresos && (
							<Box data-testid="anses-ingresos">
								<Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>
									Ingresos de las últimas 24 horas: {ingresos.total}
									{Object.entries(ingresos.porVia)
										.map(([via, v]) => ` · ${via === "proxy" ? "proxy" : "IP del servidor"}: ${v.ok} bien, ${v.fallidos} con fallo`)
										.join("")}
								</Typography>
								{Object.entries(ingresos.porVia)
									.filter(([, v]) => v.freno)
									.map(([via, v]) => (
										<Alert key={via} severity="error" sx={{ mb: 0.5 }}>
											Freno activo por {via === "proxy" ? "el proxy" : "la IP del servidor"}: {v.freno!.fallos} ingresos seguidos fallidos.
											Se retoma el {new Date(v.freno!.hasta).toLocaleString("es-AR")}.
										</Alert>
									))}
								{ingresos.ultimos.slice(0, 6).map((i, n) => (
									<Typography
										key={n}
										variant="caption"
										color="text.secondary"
										sx={{ display: "block", fontVariantNumeric: "tabular-nums" }}
									>
										{new Date(i.cuando).toLocaleString("es-AR")} · {i.via === "proxy" ? "proxy" : "IP del servidor"} · {i.tipo || "lectura"}{" "}
										·{" "}
										<Box component="span" sx={{ color: i.resultado === "ok" ? "success.main" : "error.main", fontWeight: 600 }}>
											{i.resultado === "ok" ? "bien" : i.resultado.replace(/_/g, " ")}
										</Box>
										{i.duracionSeg != null ? ` · ${i.duracionSeg} s` : ""}
									</Typography>
								))}
							</Box>
						)}
						<Divider />
						<Typography variant="subtitle2">Pack Previsional</Typography>
						<Box>
							<FormControlLabel
								control={<Switch checked={venta} disabled={config?.pack.venta == null} onChange={(e) => setVenta(e.target.checked)} />}
								label="Mostrar y vender el Pack Previsional en la app"
							/>
							<Typography variant="caption" color="text.secondary" sx={{ display: "block", ml: 6 }}>
								Apagado, el pack no aparece en Suscripción, en la página de planes ni en las carpetas, y no se puede contratar. Lo siguen
								viendo las cuentas que ya lo tienen; administradores y cuentas de prueba pueden contratarlo para probar. Rige al instante.
							</Typography>
						</Box>
						<Box>
							<FormControlLabel
								control={<Switch checked={exigirPack} onChange={(e) => setExigirPack(e.target.checked)} />}
								label="Exigir el Pack Previsional para leer Mi ANSES"
							/>
							<Typography variant="caption" color="text.secondary" sx={{ display: "block", ml: 6 }}>
								Encendido, el worker no ingresa a Mi ANSES con las claves de cuentas sin el pack (plan pago con el adicional, o habilitación
								manual). Lo ya leído se conserva y la lectura se retoma sola cuando la cuenta tiene el pack.
							</Typography>
						</Box>
						<Box data-testid="pack-cupos">
							<Typography variant="subtitle2" sx={{ mb: 1 }}>
								Cupos por bloque del pack
							</Typography>
							<Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
								<TextField
									label="Clientes de Mi ANSES"
									size="small"
									value={cupos.clientesPorBloque}
									onChange={(e) => setCupos((c) => ({ ...c, clientesPorBloque: e.target.value }))}
									error={!entero(cupos.clientesPorBloque, 1, 200)}
									helperText="De 1 a 200"
									inputProps={{ inputMode: "numeric", "data-testid": "cupo-clientes" }}
								/>
								<TextField
									label="Casos calculados por mes"
									size="small"
									value={cupos.casosPorBloque}
									onChange={(e) => setCupos((c) => ({ ...c, casosPorBloque: e.target.value }))}
									error={!entero(cupos.casosPorBloque, 1, 1000)}
									helperText="De 1 a 1000"
									inputProps={{ inputMode: "numeric", "data-testid": "cupo-casos" }}
								/>
								<TextField
									label="Cálculos guardados extra"
									size="small"
									value={cupos.guardadosPorBloque}
									onChange={(e) => setCupos((c) => ({ ...c, guardadosPorBloque: e.target.value }))}
									error={!entero(cupos.guardadosPorBloque, 0, 1000)}
									helperText="De 0 a 1000"
									inputProps={{ inputMode: "numeric", "data-testid": "cupo-guardados" }}
								/>
							</Stack>
							<Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
								El mes de los casos empieza el día en que la cuenta contrató el pack. Recalcular el mismo caso no suma. Si bajás los
								clientes, las claves que sobran dejan de leerse (se leen las más antiguas) y quedan «sin lugar en el Pack». Rige en un
								minuto como mucho, en la app, la tarjeta del pack y el worker.
							</Typography>
						</Box>
						{sinPack && sinPack.credenciales > 0 && (
							<Alert severity={exigirPack ? "error" : "info"}>
								{sinPack.credenciales === 1 ? "1 credencial activa" : `${sinPack.credenciales} credenciales activas`} de{" "}
								{sinPack.cuentas === 1 ? "1 cuenta" : `${sinPack.cuentas} cuentas`} sin pack (de {sinPack.total} en total)
								{exigirPack ? ": dejan de leerse desde la próxima pasada." : " dejarían de leerse si se exige."}
							</Alert>
						)}
						{sinPack && sinPack.credenciales === 0 && sinPack.total > 0 && (
							<Alert severity="success">Todas las credenciales activas son de cuentas con pack.</Alert>
						)}
						<Typography variant="caption" color="text.secondary">
							Los cambios rigen desde la próxima lectura, sin reiniciar el worker.
							{config?.updatedAt ? ` Último cambio: ${fecha(config.updatedAt)}${config.updatedBy ? ` (${config.updatedBy})` : ""}.` : ""}
						</Typography>
					</Stack>
				)}
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose} disabled={saving} sx={{ textTransform: "none" }}>
					Cancelar
				</Button>
				<Button
					variant="contained"
					onClick={guardar}
					disabled={!form || saving || !urlValida || !ritmoValido || !cuposValidos || sinCambios}
					sx={{ textTransform: "none" }}
				>
					{saving ? "Guardando…" : "Guardar"}
				</Button>
			</DialogActions>
		</Dialog>
	);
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
	const [configOpen, setConfigOpen] = useState(false);
	const [avisosOn, setAvisosOn] = useState<boolean | null>(null);
	const cerrarConfig = useCallback(() => setConfigOpen(false), []);
	const [ofertaOpen, setOfertaOpen] = useState(false);
	const cerrarOferta = useCallback(() => setOfertaOpen(false), []);
	const [usoOpen, setUsoOpen] = useState(false);
	const cerrarUso = useCallback(() => setUsoOpen(false), []);

	useEffect(() => {
		ansesCredentialsService
			.getConfig()
			.then((r) => setAvisosOn(r.data.avisos.enabled))
			.catch(() => setAvisosOn(null));
	}, []);
	const [carpetaDialog, setCarpetaDialog] = useState<{ cred: AnsesCredential | null; folderId: string }>({ cred: null, folderId: "" });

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
						variant="outlined"
						color={avisosOn ? "success" : "secondary"}
						startIcon={<Setting2 size={18} />}
						onClick={() => setConfigOpen(true)}
						sx={{ textTransform: "none" }}
					>
						{avisosOn === null ? "Configuración" : avisosOn ? "Configuración · avisos encendidos" : "Configuración · avisos apagados"}
					</Button>
					<Button
						variant="outlined"
						startIcon={<ShoppingCart size={18} />}
						onClick={() => setOfertaOpen(true)}
						sx={{ textTransform: "none" }}
					>
						Oferta del pack
					</Button>
					<Button variant="outlined" startIcon={<Chart size={18} />} onClick={() => setUsoOpen(true)} sx={{ textTransform: "none" }}>
						Uso del pack
					</Button>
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
														setCarpetaDialog({ cred: c, folderId: "" });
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
			<ConfigAvisosDialog open={configOpen} onClose={cerrarConfig} onSaved={(c) => setAvisosOn(c.avisos.enabled)} />
			<PackContenidoDialog open={ofertaOpen} onClose={cerrarOferta} />
			<PackUsoDialog open={usoOpen} onClose={cerrarUso} />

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
							}}
							disabled={saving}
							required
							autoComplete="off"
							helperText="Correo de la cuenta dueña de la carpeta"
						/>
						<SelectorCarpeta
							userEmail={form.userEmail}
							value={form.folderId}
							onChange={(folderId) => setForm({ ...form, folderId })}
							disabled={saving}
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
							placeholder="XX-XXXXXXXX-X"
							helperText="Solo números: los guiones se ponen solos"
							value={form.cuil}
							onChange={(e) => setForm({ ...form, cuil: formatearCuil(e.target.value) })}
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
					{carpetaDialog.cred && (
						<SelectorCarpeta
							userEmail={carpetaDialog.cred.userEmail || ""}
							value={carpetaDialog.folderId}
							onChange={(folderId) => setCarpetaDialog({ ...carpetaDialog, folderId })}
							actual={carpetaDialog.cred.folderId}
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
