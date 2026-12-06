import React, { useCallback, useEffect, useMemo, useState } from "react";

// material-ui
import {
	Alert,
	Autocomplete,
	Box,
	Button,
	Checkbox,
	Chip,
	Dialog,
	DialogActions,
	DialogContent,
	DialogTitle,
	FormControlLabel,
	IconButton,
	MenuItem,
	Stack,
	Switch,
	Tab,
	Table,
	TableBody,
	TableCell,
	TableContainer,
	TableHead,
	TableRow,
	Tabs,
	TextField,
	Tooltip,
	Typography,
} from "@mui/material";
import { useSnackbar } from "notistack";

// project imports
import MainCard from "components/MainCard";
import ScrollX from "components/ScrollX";
import TableSkeleton from "components/UI/TableSkeleton";
import ConfirmDialog from "components/admin/ConfirmDialog";
import {
	erroresDe,
	guardarEntrada,
	habilitarEntrada,
	leerCatalogo,
	periodoCorto,
	quitarEntrada,
	type Catalogo,
	type Criterio,
	type Patron,
	type Segmento,
	type TipoEntrada,
} from "api/previsionalCatalogo";

// icons
import { Add, ArrowRotateLeft, Edit, Refresh, Trash } from "iconsax-react";

type Entrada = Criterio | Patron;
interface Borrador {
	tipo: TipoEntrada;
	nuevo: boolean;
	id: string;
	label: string;
	habilitado: boolean;
	orden: number;
	nota: string;
	fallo?: string;
	segmentos?: Segmento[];
	requiere?: string[];
	descripcion?: string;
	tramos?: Segmento[];
	generador?: string | null;
	estricto?: boolean;
	noInferiorAlPercibido?: boolean;
}

const ORIGEN: Record<string, { texto: string; color: "default" | "warning" | "info" }> = {
	fabrica: { texto: "De fábrica", color: "default" },
	modificado: { texto: "Modificado", color: "warning" },
	panel: { texto: "Creado en el panel", color: "info" },
};

const periodosDe = (e: Entrada) =>
	e.tipo === "criterio"
		? e.segmentos.map((s) => `${periodoCorto(s.desde)} a ${periodoCorto(s.hasta)}${s.relleno ? " (acompaña)" : ""}`)
		: e.tramos.map((s) => `desde ${periodoCorto(s.desde)}`);

const borradorDe = (e: Entrada): Borrador => ({ ...JSON.parse(JSON.stringify(e)), nuevo: false });
const borradorNuevo = (tipo: TipoEntrada, orden: number): Borrador =>
	tipo === "criterio"
		? {
				tipo,
				nuevo: true,
				id: "",
				label: "",
				fallo: "",
				nota: "",
				orden,
				habilitado: false,
				segmentos: [{ indice: "", desde: "", hasta: "" }],
				requiere: [],
		  }
		: {
				tipo,
				nuevo: true,
				id: "",
				label: "",
				descripcion: "",
				nota: "",
				orden,
				habilitado: false,
				tramos: [{ indice: "aumentos_generales_anses", desde: null }],
				estricto: false,
				noInferiorAlPercibido: false,
				generador: null,
		  };

export default function CatalogoCriterios() {
	const { enqueueSnackbar } = useSnackbar();
	const [catalogo, setCatalogo] = useState<Catalogo | null>(null);
	const [cargando, setCargando] = useState(true);
	const [tab, setTab] = useState(0);
	const [ocupado, setOcupado] = useState<string | null>(null);
	const [borrador, setBorrador] = useState<Borrador | null>(null);
	const [erroresForm, setErroresForm] = useState<string[]>([]);
	const [guardando, setGuardando] = useState(false);
	const [aQuitar, setAQuitar] = useState<Entrada | null>(null);
	// filtros de las tablas de criterios y patrones
	const [origen, setOrigen] = useState<"todos" | "asistente" | "bluecorp">("todos");
	const [estado, setEstado] = useState<"todos" | "habilitados" | "apagados">("todos");
	const [busqueda, setBusqueda] = useState("");

	const cargar = useCallback(async () => {
		setCargando(true);
		try {
			setCatalogo(await leerCatalogo());
		} catch (e) {
			enqueueSnackbar(erroresDe(e)[0], { variant: "error" });
		} finally {
			setCargando(false);
		}
	}, [enqueueSnackbar]);

	useEffect(() => {
		cargar();
	}, [cargar]);

	const nombreIndice = useMemo(() => new Map((catalogo?.indices || []).map((i) => [i.value, i.label])), [catalogo]);
	const nombreEntrada = useMemo(
		() => new Map([...(catalogo?.criterios || []), ...(catalogo?.patrones || [])].map((e) => [`${e.tipo}:${e.id}`, e.label])),
		[catalogo],
	);

	const alternar = async (e: Entrada) => {
		setOcupado(`${e.tipo}:${e.id}`);
		try {
			setCatalogo(await habilitarEntrada(e.tipo, e.id, !e.habilitado));
			enqueueSnackbar(e.habilitado ? "Quedó fuera de la pantalla del usuario" : "Habilitado en la pantalla del usuario", {
				variant: "success",
			});
		} catch (err) {
			enqueueSnackbar(erroresDe(err).join(" "), { variant: "error", autoHideDuration: 8000 });
		} finally {
			setOcupado(null);
		}
	};

	const guardar = async () => {
		if (!borrador) return;
		setGuardando(true);
		setErroresForm([]);
		try {
			const { nuevo: _n, ...entrada } = borrador;
			const lista = borrador.tipo === "criterio" ? "segmentos" : "tramos";
			(entrada as any)[lista] = ((entrada as any)[lista] || []).map((s: Segmento) => ({ ...s, desde: s.desde || null }));
			setCatalogo(await guardarEntrada(entrada as any));
			setBorrador(null);
			enqueueSnackbar("Guardado", { variant: "success" });
		} catch (err) {
			setErroresForm(erroresDe(err));
		} finally {
			setGuardando(false);
		}
	};

	const quitar = async () => {
		if (!aQuitar) return;
		setOcupado(`${aQuitar.tipo}:${aQuitar.id}`);
		try {
			setCatalogo(await quitarEntrada(aQuitar.tipo, aQuitar.id));
			enqueueSnackbar(aQuitar.deFabrica ? "Volvió a su valor de fábrica" : "Borrado", { variant: "success" });
			setAQuitar(null);
		} catch (err) {
			enqueueSnackbar(erroresDe(err).join(" "), { variant: "error", autoHideDuration: 8000 });
		} finally {
			setOcupado(null);
		}
	};

	const plegar = (t: string) =>
		t
			.normalize("NFD")
			.replace(/[\u0300-\u036f]/g, "")
			.toLowerCase();
	const filtrar = (lista: Entrada[]) => {
		const q = plegar(busqueda.trim());
		return lista.filter((e) => {
			const grupo = e.tipo === "patron" && e.grupo === "bluecorp" ? "bluecorp" : "asistente";
			if (e.tipo === "patron" && origen !== "todos" && grupo !== origen) return false;
			if (estado !== "todos" && e.habilitado !== (estado === "habilitados")) return false;
			if (!q) return true;
			const texto = [
				e.label,
				e.id,
				e.nota,
				e.tipo === "criterio" ? e.fallo : `${e.descripcion} ${e.tribunal || ""}`,
				...(e.tipo === "criterio" ? e.segmentos : e.tramos).map((x) => nombreIndice.get(x.indice) || x.indice),
			].join(" ");
			return plegar(texto).includes(q);
		});
	};
	const hayBluecorp = (catalogo?.patrones || []).some((p) => p.grupo === "bluecorp");

	const filas = (lista: Entrada[]) =>
		lista.map((e) => {
			const clave = `${e.tipo}:${e.id}`;
			return (
				<TableRow key={clave} hover sx={{ opacity: e.habilitado ? 1 : 0.7 }}>
					<TableCell sx={{ width: 90 }}>
						<Tooltip title={e.habilitado ? "Se ofrece en la pantalla del usuario" : "No se ofrece en la pantalla del usuario"}>
							<span>
								<Switch
									checked={e.habilitado}
									disabled={ocupado === clave}
									onChange={() => alternar(e)}
									inputProps={{ "aria-label": `Habilitar ${e.label}` }}
								/>
							</span>
						</Tooltip>
					</TableCell>
					<TableCell>
						<Typography variant="subtitle2">{e.label}</Typography>
						<Typography variant="caption" color="text.secondary">
							{e.tipo === "criterio" ? e.fallo || "Sin precedente" : e.descripcion}
						</Typography>
						{e.nota && (
							<Typography variant="caption" color="warning.main" display="block">
								{e.nota}
							</Typography>
						)}
					</TableCell>
					<TableCell>
						{(e.tipo === "criterio" ? e.segmentos : e.tramos).map((s, i) => (
							<Typography key={i} variant="caption" display="block">
								{nombreIndice.get(s.indice) || s.indice}
								{s.porcentaje !== undefined ? ` (${String(s.porcentaje).replace(".", ",")} %)` : ""} — {periodosDe(e)[i]}
							</Typography>
						))}
						{e.tipo === "criterio" && e.requiere.length > 0 && (
							<Typography variant="caption" color="text.secondary" display="block">
								Requiere: {e.requiere.map((r) => nombreEntrada.get(`criterio:${r}`) || r).join(" o ")}
							</Typography>
						)}
					</TableCell>
					<TableCell sx={{ width: 150 }}>
						<Chip
							size="small"
							label={ORIGEN[e.origen]?.texto || e.origen}
							color={ORIGEN[e.origen]?.color || "default"}
							variant="outlined"
						/>
						{e.tipo === "patron" && e.grupo === "bluecorp" && (
							<Chip size="small" label="Catálogo de BlueCorp" variant="outlined" sx={{ mt: 0.5 }} />
						)}
					</TableCell>
					<TableCell align="right" sx={{ width: 110, whiteSpace: "nowrap" }}>
						<Tooltip title="Editar">
							<IconButton size="small" aria-label={`Editar ${e.label}`} onClick={() => (setErroresForm([]), setBorrador(borradorDe(e)))}>
								<Edit size={18} />
							</IconButton>
						</Tooltip>
						{e.origen !== "fabrica" && (
							<Tooltip title={e.deFabrica ? "Volver al valor de fábrica" : "Borrar"}>
								<IconButton
									size="small"
									color={e.deFabrica ? "default" : "error"}
									aria-label={`${e.deFabrica ? "Restaurar" : "Borrar"} ${e.label}`}
									onClick={() => setAQuitar(e)}
								>
									{e.deFabrica ? <ArrowRotateLeft size={18} /> : <Trash size={18} />}
								</IconButton>
							</Tooltip>
						)}
					</TableCell>
				</TableRow>
			);
		});

	const tabla = (lista: Entrada[], columnaPeriodo: string) => (
		<ScrollX>
			<TableContainer>
				<Table size="small">
					<TableHead>
						<TableRow>
							<TableCell>En pantalla</TableCell>
							<TableCell>Nombre y fallo</TableCell>
							<TableCell>{columnaPeriodo}</TableCell>
							<TableCell>Origen</TableCell>
							<TableCell />
						</TableRow>
					</TableHead>
					<TableBody>
						{cargando && !catalogo ? (
							<TableSkeleton rows={6} columns={5} />
						) : lista.length ? (
							filas(lista)
						) : (
							<TableRow>
								<TableCell colSpan={5} align="center">
									<Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
										Ninguna entrada coincide con los filtros.
									</Typography>
								</TableCell>
							</TableRow>
						)}
					</TableBody>
				</Table>
			</TableContainer>
		</ScrollX>
	);

	const lista = borrador?.tipo === "criterio" ? "segmentos" : "tramos";
	const segmentos: Segmento[] = (borrador && ((borrador as any)[lista] as Segmento[])) || [];
	const cambiar = (cambios: Partial<Borrador>) => setBorrador((b) => (b ? { ...b, ...cambios } : b));
	const cambiarSegmento = (i: number, cambios: Partial<Segmento>) =>
		cambiar({ [lista]: segmentos.map((s, j) => (j === i ? { ...s, ...cambios } : s)) } as any);
	const siguienteOrden = (l: Entrada[]) => (l.length ? Math.max(...l.map((e) => e.orden)) + 10 : 10);

	return (
		<MainCard
			title="Criterios de movilidad del retroactivo"
			secondary={
				<Stack direction="row" spacing={1}>
					<Button size="small" startIcon={<Refresh size={16} />} onClick={cargar} disabled={cargando}>
						Actualizar
					</Button>
					{tab < 2 && catalogo && (
						<Button
							size="small"
							variant="contained"
							startIcon={<Add size={16} />}
							onClick={() => (
								setErroresForm([]),
								setBorrador(
									borradorNuevo(
										tab === 0 ? "criterio" : "patron",
										siguienteOrden((tab === 0 ? catalogo.criterios : catalogo.patrones) as Entrada[]),
									),
								)
							)}
						>
							{tab === 0 ? "Nuevo criterio" : "Nuevo patrón"}
						</Button>
					)}
				</Stack>
			}
		>
			<Alert severity="info" sx={{ mb: 2 }}>
				El motor calcula todos los índices de la pestaña «Índices del motor». Acá se decide cuáles ofrece el asistente del retroactivo, con
				qué nombre, qué fallo los respalda y en qué período rigen. Apagar un criterio lo saca de la pantalla del usuario; los cálculos
				guardados que ya lo usan se siguen abriendo.
			</Alert>
			<Tabs value={tab} onChange={(_e, v) => setTab(v)} sx={{ mb: 2 }}>
				<Tab label={`Criterios por período (${catalogo?.criterios.length ?? "…"})`} />
				<Tab label={`Patrones (${catalogo?.patrones.length ?? "…"})`} />
				<Tab label={`Índices del motor (${catalogo?.indices.length ?? "…"})`} />
			</Tabs>

			{tab < 2 && (
				<Stack direction={{ xs: "column", md: "row" }} spacing={1.5} alignItems={{ md: "center" }} sx={{ mb: 2 }}>
					<TextField
						size="small"
						label="Buscar"
						placeholder="Nombre, fallo, tribunal o índice"
						value={busqueda}
						onChange={(e) => setBusqueda(e.target.value)}
						sx={{ minWidth: 280 }}
					/>
					<TextField
						select
						size="small"
						label="En pantalla"
						value={estado}
						onChange={(e) => setEstado(e.target.value as typeof estado)}
						sx={{ minWidth: 170 }}
					>
						<MenuItem value="todos">Todos</MenuItem>
						<MenuItem value="habilitados">Habilitados</MenuItem>
						<MenuItem value="apagados">Apagados</MenuItem>
					</TextField>
					{tab === 1 && hayBluecorp && (
						<TextField
							select
							size="small"
							label="Origen"
							value={origen}
							onChange={(e) => setOrigen(e.target.value as typeof origen)}
							sx={{ minWidth: 220 }}
						>
							<MenuItem value="todos">Todos</MenuItem>
							<MenuItem value="asistente">Patrones del asistente</MenuItem>
							<MenuItem value="bluecorp">Catálogo de BlueCorp</MenuItem>
						</TextField>
					)}
					{catalogo && (
						<Typography variant="caption" color="text.secondary">
							{filtrar((tab === 0 ? catalogo.criterios : catalogo.patrones) as Entrada[]).length} de{" "}
							{((tab === 0 ? catalogo.criterios : catalogo.patrones) as Entrada[]).length} ·{" "}
							{((tab === 0 ? catalogo.criterios : catalogo.patrones) as Entrada[]).filter((e) => e.habilitado).length} habilitados
						</Typography>
					)}
				</Stack>
			)}
			{tab === 0 && tabla(filtrar(catalogo?.criterios || []), "Índice y período")}
			{tab === 1 && tabla(filtrar(catalogo?.patrones || []), "Tramos")}
			{tab === 2 && (
				<ScrollX>
					<TableContainer>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Índice del motor</TableCell>
									<TableCell>En la pantalla</TableCell>
									<TableCell>Criterios por período</TableCell>
									<TableCell>Patrones</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{(catalogo?.indices || []).map((i) => (
									<TableRow key={i.value} hover>
										<TableCell>
											<Typography variant="subtitle2">{i.label}</Typography>
											<Typography variant="caption" color="text.secondary">
												{i.value}
											</Typography>
										</TableCell>
										<TableCell>
											<Chip
												size="small"
												color={i.enPantalla ? "success" : i.criterios.length + i.patrones.length ? "warning" : "default"}
												label={i.enPantalla ? "Habilitado" : i.criterios.length + i.patrones.length ? "Apagado" : "Solo en el motor"}
											/>
										</TableCell>
										{[
											i.criterios.map((c) => ({ ...c, k: `criterio:${c.id}` })),
											i.patrones.map((c) => ({ ...c, k: `patron:${c.id}` })),
										].map((usos, n) => (
											<TableCell key={n}>
												{usos.length
													? usos.map((u) => (
															<Typography
																key={u.k}
																variant="caption"
																display="block"
																color={u.habilitado ? "text.primary" : "text.secondary"}
															>
																{nombreEntrada.get(u.k) || u.id}
																{u.habilitado ? "" : " (apagado)"}
															</Typography>
													  ))
													: "—"}
											</TableCell>
										))}
									</TableRow>
								))}
							</TableBody>
						</Table>
					</TableContainer>
				</ScrollX>
			)}

			<Dialog open={!!borrador} onClose={() => !guardando && setBorrador(null)} maxWidth="md" fullWidth>
				{borrador && (
					<>
						<DialogTitle>
							{borrador.nuevo
								? borrador.tipo === "criterio"
									? "Nuevo criterio por período"
									: "Nuevo patrón"
								: `Editar: ${borrador.label}`}
						</DialogTitle>
						<DialogContent dividers>
							<Stack spacing={2}>
								{erroresForm.length > 0 && (
									<Alert severity="error">
										{erroresForm.map((m, i) => (
											<div key={i}>{m}</div>
										))}
									</Alert>
								)}
								<Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
									<TextField
										label="Identificador"
										value={borrador.id || ""}
										disabled={!borrador.nuevo}
										onChange={(e) => cambiar({ id: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_") })}
										helperText={borrador.nuevo ? "Minúsculas, números y guion bajo. No se puede cambiar después." : " "}
										sx={{ minWidth: 240 }}
									/>
									<TextField
										label="Orden"
										type="number"
										value={borrador.orden ?? 1000}
										onChange={(e) => cambiar({ orden: Number(e.target.value) })}
										sx={{ width: 120 }}
									/>
									<FormControlLabel
										control={<Switch checked={!!borrador.habilitado} onChange={(e) => cambiar({ habilitado: e.target.checked })} />}
										label="Ofrecer en la pantalla del usuario"
									/>
								</Stack>
								<TextField label="Nombre" value={borrador.label || ""} onChange={(e) => cambiar({ label: e.target.value })} fullWidth />
								{borrador.tipo === "criterio" ? (
									<TextField
										label="Fallo que lo respalda"
										value={borrador.fallo || ""}
										onChange={(e) => cambiar({ fallo: e.target.value })}
										helperText="Carátula corta, tribunal y fecha. Sin fallo no se puede habilitar."
										fullWidth
									/>
								) : (
									<TextField
										label="Descripción"
										value={borrador.descripcion || ""}
										onChange={(e) => cambiar({ descripcion: e.target.value })}
										multiline
										minRows={2}
										fullWidth
									/>
								)}
								<TextField
									label="Nota interna (no se muestra al usuario)"
									value={borrador.nota || ""}
									onChange={(e) => cambiar({ nota: e.target.value })}
									fullWidth
								/>

								<Typography variant="subtitle2">{borrador.tipo === "criterio" ? "Períodos" : "Tramos"}</Typography>
								{segmentos.map((s, i) => (
									<Stack key={i} direction={{ xs: "column", sm: "row" }} spacing={1} alignItems="center">
										<TextField
											select
											label="Índice del motor"
											value={s.indice || ""}
											onChange={(e) => cambiarSegmento(i, { indice: e.target.value })}
											sx={{ flex: 1, minWidth: 260 }}
										>
											{(catalogo?.indices || []).map((x) => (
												<MenuItem key={x.value} value={x.value}>
													{x.label}
												</MenuItem>
											))}
										</TextField>
										<TextField
											label="Desde"
											placeholder="AAAA-MM"
											value={s.desde || ""}
											disabled={borrador.tipo === "patron" && i === 0}
											onChange={(e) => cambiarSegmento(i, { desde: e.target.value })}
											helperText={i === 0 ? "Vacío = haber inicial" : " "}
											sx={{ width: 150 }}
										/>
										{borrador.tipo === "criterio" && (
											<>
												<TextField
													label="Hasta"
													placeholder="AAAA-MM"
													value={s.hasta || ""}
													onChange={(e) => cambiarSegmento(i, { hasta: e.target.value })}
													helperText=" "
													sx={{ width: 150 }}
												/>
												<Tooltip title="Tramo de acompañamiento: cede ante cualquier otro criterio elegido">
													<FormControlLabel
														control={<Checkbox checked={!!s.relleno} onChange={(e) => cambiarSegmento(i, { relleno: e.target.checked })} />}
														label="Acompaña"
													/>
												</Tooltip>
											</>
										)}
										<IconButton
											aria-label="Quitar"
											disabled={segmentos.length === 1}
											onClick={() => cambiar({ [lista]: segmentos.filter((_s, j) => j !== i) } as any)}
										>
											<Trash size={18} />
										</IconButton>
									</Stack>
								))}
								<Box>
									<Button
										size="small"
										startIcon={<Add size={16} />}
										onClick={() =>
											cambiar({
												[lista]: [...segmentos, { indice: "", desde: "", ...(borrador.tipo === "criterio" ? { hasta: "" } : {}) }],
											} as any)
										}
									>
										{borrador.tipo === "criterio" ? "Agregar período" : "Agregar tramo"}
									</Button>
								</Box>

								{borrador.tipo === "criterio" ? (
									<Autocomplete
										multiple
										options={(catalogo?.criterios || []).filter((c) => c.id !== borrador.id).map((c) => c.id)}
										getOptionLabel={(id) => nombreEntrada.get(`criterio:${id}`) || id}
										value={borrador.requiere || []}
										onChange={(_e, v) => cambiar({ requiere: v })}
										renderInput={(params) => <TextField {...params} label="Solo se puede elegir si está tildado alguno de estos" />}
									/>
								) : (
									<Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
										<FormControlLabel
											control={
												<Checkbox
													checked={!!borrador.noInferiorAlPercibido}
													onChange={(e) => cambiar({ noInferiorAlPercibido: e.target.checked })}
												/>
											}
											label="Al elegirlo, el haber reclamado no puede ser inferior al percibido"
										/>
										<FormControlLabel
											control={<Checkbox checked={!!borrador.estricto} onChange={(e) => cambiar({ estricto: e.target.checked })} />}
											label="Reconocerlo en un cálculo guardado solo si coinciden las fechas"
										/>
									</Stack>
								)}
								{borrador.tipo === "patron" && borrador.generador && (
									<Alert severity="warning">
										Este patrón recorta sus tramos según la fecha inicial con una regla propia de la pantalla ({borrador.generador}); los
										tramos de acá son su forma completa.
									</Alert>
								)}
							</Stack>
						</DialogContent>
						<DialogActions>
							<Button onClick={() => setBorrador(null)} disabled={guardando}>
								Cancelar
							</Button>
							<Button variant="contained" onClick={guardar} disabled={guardando}>
								{guardando ? "Guardando…" : "Guardar"}
							</Button>
						</DialogActions>
					</>
				)}
			</Dialog>

			<ConfirmDialog
				open={!!aQuitar}
				title={aQuitar ? (aQuitar.deFabrica ? `¿Volver «${aQuitar.label}» a su valor de fábrica?` : `¿Borrar «${aQuitar.label}»?`) : ""}
				description={
					aQuitar?.deFabrica
						? "Se pierden los cambios hechos en el panel sobre esta entrada."
						: "Deja de existir en el catálogo. Los cálculos guardados que lo usan se siguen abriendo."
				}
				confirmLabel={aQuitar?.deFabrica ? "Restaurar" : "Borrar"}
				confirmColor={aQuitar?.deFabrica ? "primary" : "error"}
				loading={!!ocupado}
				onConfirm={quitar}
				onClose={() => setAQuitar(null)}
			/>
		</MainCard>
	);
}
