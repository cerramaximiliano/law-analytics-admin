import { useCallback, useEffect, useMemo, useState } from "react";
import {
	Alert,
	Box,
	Button,
	Chip,
	FormControl,
	FormControlLabel,
	IconButton,
	InputAdornment,
	InputLabel,
	Link,
	MenuItem,
	Paper,
	Select,
	SelectChangeEvent,
	Skeleton,
	Stack,
	Switch,
	Table,
	TableBody,
	TableCell,
	TableContainer,
	TableHead,
	TablePagination,
	TableRow,
	TextField,
	Tooltip,
	Typography,
	alpha,
	useTheme,
} from "@mui/material";
import { CloseCircle, ExportSquare, Refresh, SearchNormal1 } from "iconsax-react";
import { useSnackbar } from "notistack";
import HcRelevamientoService, {
	BeneficioRevision,
	BeneficiosRevisionParams,
	BeneficiosRevisionResponse,
	ClasePrestacion,
	MOTIVO_LABEL,
	MotivoRevision,
	OrdenBeneficios,
} from "api/hcRelevamiento";
import { BRAND_BLUE, STALE_AMBER, headerBorder } from "themes/dashboardTokens";
import { EstadoChip, MotivoChip, ROJO, fmtFechaHora, headSx } from "./comun";
import CasoDrawer from "./CasoDrawer";
import { clickableProps } from "utils/a11y";

const ORDENES: [OrdenBeneficios, string][] = [
	["-expediente", "Expediente más nuevo primero"],
	["expediente", "Expediente más viejo primero"],
	["pendientes", "Menos datos por completar primero"],
	["-pendientes", "Más datos por completar primero"],
	["-fad", "FAD más reciente primero"],
	["fad", "FAD más antigua primero"],
	["-movFecha", "Constancia más reciente primero"],
	["caratula", "Carátula (A–Z)"],
];

const MAX_CHIPS = 4;

/** Etiqueta corta de un campo para los chips de la tabla (la larga va en el filtro y en el detalle). */
const corta = (etiqueta: string) => etiqueta.replace(/ \(.*\)$/, "").replace(/^Fecha de adquisición del derecho$/, "FAD");

const conteo = (n: number | undefined) => (n ? ` (${n.toLocaleString("es-AR")})` : "");

export function expedienteTexto(d: Pick<BeneficioRevision, "fuero" | "causaNumber" | "causaYear">): string {
	return d.causaNumber ? `${d.fuero || "CSS"} ${d.causaNumber}/${d.causaYear ?? "—"}` : "—";
}

/**
 * Beneficios cuya constancia quedó en «insumo»: la lectura del OCR no alcanza para juzgarlos. Uno por beneficio, con los
 * identificadores del expediente y de la constancia (para ir a buscar la resolución a ANSES), los motivos de revisión y
 * qué datos faltan. Al abrir uno se ve lo extraído campo por campo, se cargan a mano los datos ilegibles o se sube una
 * constancia nueva.
 */
export default function BeneficiosRevisionTab() {
	const theme = useTheme();
	const isDark = theme.palette.mode === "dark";
	const { enqueueSnackbar } = useSnackbar();

	const [data, setData] = useState<BeneficiosRevisionResponse | null>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [page, setPage] = useState(0);
	const [rowsPerPage, setRowsPerPage] = useState(25);
	const [texto, setTexto] = useState("");
	const [q, setQ] = useState("");
	const [motivo, setMotivo] = useState<MotivoRevision | "ninguno" | "">("");
	const [clase, setClase] = useState<ClasePrestacion | "">("");
	const [anio, setAnio] = useState("");
	const [fadAnio, setFadAnio] = useState("");
	const [falta, setFalta] = useState("");
	const [revision, setRevision] = useState<"sin_revisar" | "corregida" | "">("");
	const [conCarga, setConCarga] = useState(false);
	const [copias, setCopias] = useState(false);
	const [orden, setOrden] = useState<OrdenBeneficios>("-expediente");
	const [seleccion, setSeleccion] = useState<string | null>(null);

	// el texto se aplica medio segundo después de dejar de escribir
	useEffect(() => {
		const t = setTimeout(() => {
			setQ(texto.trim());
			setPage(0);
		}, 500);
		return () => clearTimeout(t);
	}, [texto]);

	const cargar = useCallback(
		async (refrescar = false) => {
			try {
				setLoading(true);
				setError(null);
				const params: BeneficiosRevisionParams = {
					page: page + 1,
					limit: rowsPerPage,
					orden,
					alcance: copias ? "constancias" : "beneficios",
				};
				if (q) params.q = q;
				if (motivo) params.motivo = motivo;
				if (clase) params.clase = clase;
				if (anio) params.anio = anio;
				if (fadAnio) params.fadAnio = fadAnio;
				if (falta) params.falta = falta;
				if (revision) params.revision = revision;
				if (conCarga) params.carga = "con";
				if (refrescar) params.refrescar = "1";
				setData(await HcRelevamientoService.listBeneficiosRevision(params));
			} catch (err: any) {
				const msg = err?.response?.data?.message || "Error listando los beneficios en revisión";
				setError(msg);
				enqueueSnackbar(msg, { variant: "error" });
			} finally {
				setLoading(false);
			}
		},
		[page, rowsPerPage, orden, copias, q, motivo, clase, anio, fadAnio, falta, revision, conCarga, enqueueSnackbar],
	);

	useEffect(() => {
		cargar();
	}, [cargar]);

	const f = data?.facetas;
	const campos = useMemo(() => data?.etiquetas.campos || {}, [data]);
	const clases = data?.etiquetas.clases || {};
	const anios = useMemo(() => Object.keys(f?.anio || {}).sort((a, b) => b.localeCompare(a)), [f]);
	const fadAnios = useMemo(
		() =>
			Object.keys(f?.fadAnio || {})
				.filter((a) => a !== "sin")
				.sort((a, b) => b.localeCompare(a)),
		[f],
	);
	const faltas = useMemo(() => Object.entries(f?.falta || {}).sort((a, b) => b[1] - a[1]), [f]);
	const hayFiltros = !!(q || motivo || clase || anio || fadAnio || falta || revision || conCarga);
	const limpiar = () => {
		setTexto("");
		setQ("");
		setMotivo("");
		setClase("");
		setAnio("");
		setFadAnio("");
		setFalta("");
		setRevision("");
		setConCarga(false);
		setPage(0);
	};
	const sel = (set: (v: any) => void) => (e: SelectChangeEvent<string>) => {
		set(e.target.value);
		setPage(0);
	};
	const docs = data?.docs || [];
	const colSpan = 7;

	return (
		<Stack spacing={2}>
			<Typography variant="body2" color="text.secondary" sx={{ maxWidth: 900 }}>
				Constancias de ANSES que el evaluador dejó en <b>insumo</b>: lo que se leyó no alcanza para juzgar el cálculo. Cada fila es un
				beneficio (la mejor constancia de las copias que hay en el expediente). Abrí una para ver qué se extrajo y qué falta, completar a
				mano lo ilegible o subir una constancia nueva. El expediente y la carátula sirven para pedir la resolución a ANSES.
			</Typography>

			<Paper variant="outlined" sx={{ p: 2, borderColor: headerBorder(isDark), borderRadius: 1.5 }}>
				<Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
					<TextField
						size="small"
						label="Buscar"
						placeholder="Expediente (12345/2020), carátula o id"
						value={texto}
						onChange={(e) => setTexto(e.target.value)}
						sx={{ minWidth: { xs: "100%", sm: 300 } }}
						InputProps={{
							startAdornment: (
								<InputAdornment position="start">
									<SearchNormal1 size={16} />
								</InputAdornment>
							),
							endAdornment: texto ? (
								<InputAdornment position="end">
									<IconButton size="small" aria-label="Borrar la búsqueda" onClick={() => setTexto("")}>
										<CloseCircle size={16} />
									</IconButton>
								</InputAdornment>
							) : undefined,
						}}
					/>
					<FormControl size="small" sx={{ minWidth: 240 }}>
						<InputLabel>Motivo de revisión</InputLabel>
						<Select value={motivo} label="Motivo de revisión" onChange={sel(setMotivo)}>
							<MenuItem value="">— todos —</MenuItem>
							{(Object.keys(MOTIVO_LABEL) as MotivoRevision[])
								.filter((m) => f?.motivo[m])
								.map((m) => (
									<MenuItem key={m} value={m}>
										{MOTIVO_LABEL[m]}
										{conteo(f?.motivo[m])}
									</MenuItem>
								))}
							{!!f?.motivo.ninguno && <MenuItem value="ninguno">Sin motivo de lectura{conteo(f.motivo.ninguno)}</MenuItem>}
						</Select>
					</FormControl>
					<FormControl size="small" sx={{ minWidth: 200 }}>
						<InputLabel>Tipo de prestación</InputLabel>
						<Select value={clase} label="Tipo de prestación" onChange={sel(setClase)}>
							<MenuItem value="">— todos —</MenuItem>
							{Object.entries(clases)
								.filter(([k]) => f?.clase[k])
								.map(([k, label]) => (
									<MenuItem key={k} value={k}>
										{label}
										{conteo(f?.clase[k])}
									</MenuItem>
								))}
						</Select>
					</FormControl>
					<FormControl size="small" sx={{ minWidth: 150 }}>
						<InputLabel>Año de la causa</InputLabel>
						<Select value={anio} label="Año de la causa" onChange={sel(setAnio)}>
							<MenuItem value="">— todos —</MenuItem>
							{anios.map((a) => (
								<MenuItem key={a} value={a}>
									{a}
									{conteo(f?.anio[a])}
								</MenuItem>
							))}
						</Select>
					</FormControl>
					<FormControl size="small" sx={{ minWidth: 150 }}>
						<InputLabel>Año de la FAD</InputLabel>
						<Select value={fadAnio} label="Año de la FAD" onChange={sel(setFadAnio)}>
							<MenuItem value="">— todos —</MenuItem>
							{!!f?.fadAnio.sin && <MenuItem value="sin">Sin FAD leída{conteo(f.fadAnio.sin)}</MenuItem>}
							{fadAnios.map((a) => (
								<MenuItem key={a} value={a}>
									{a}
									{conteo(f?.fadAnio[a])}
								</MenuItem>
							))}
						</Select>
					</FormControl>
					<FormControl size="small" sx={{ minWidth: 220 }}>
						<InputLabel>Dato que falta</InputLabel>
						<Select value={falta} label="Dato que falta" onChange={sel(setFalta)}>
							<MenuItem value="">— cualquiera —</MenuItem>
							{faltas.map(([k, n]) => (
								<MenuItem key={k} value={k}>
									{campos[k] || k}
									{conteo(n)}
								</MenuItem>
							))}
						</Select>
					</FormControl>
					<FormControl size="small" sx={{ minWidth: 170 }}>
						<InputLabel>Carga manual</InputLabel>
						<Select value={revision} label="Carga manual" onChange={sel(setRevision)}>
							<MenuItem value="">— todas —</MenuItem>
							<MenuItem value="sin_revisar">Sin completar{conteo(f?.revision.sin_revisar)}</MenuItem>
							<MenuItem value="corregida">Con datos cargados{conteo(f?.revision.corregida)}</MenuItem>
						</Select>
					</FormControl>
					<FormControl size="small" sx={{ minWidth: 250 }}>
						<InputLabel>Orden</InputLabel>
						<Select value={orden} label="Orden" onChange={sel(setOrden)}>
							{ORDENES.map(([k, label]) => (
								<MenuItem key={k} value={k}>
									{label}
								</MenuItem>
							))}
						</Select>
					</FormControl>
				</Stack>
				<Stack direction="row" spacing={2} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 1.5 }}>
					<FormControlLabel
						control={
							<Switch
								size="small"
								checked={conCarga}
								onChange={(e) => {
									setConCarga(e.target.checked);
									setPage(0);
								}}
							/>
						}
						label={<Typography variant="body2">Con constancia nueva subida</Typography>}
					/>
					<Tooltip title="Un mismo beneficio suele estar en más de un PDF del expediente. Por defecto se muestra una constancia por beneficio.">
						<FormControlLabel
							control={
								<Switch
									size="small"
									checked={copias}
									onChange={(e) => {
										setCopias(e.target.checked);
										setPage(0);
									}}
								/>
							}
							label={<Typography variant="body2">Mostrar también las copias</Typography>}
						/>
					</Tooltip>
					{hayFiltros && (
						<Button size="small" onClick={limpiar}>
							Limpiar filtros
						</Button>
					)}
					<Box sx={{ flex: 1 }} />
					<Typography variant="caption" color="text.secondary">
						{loading && !data
							? "Armando el listado…"
							: data
							? `${data.total.toLocaleString("es-AR")} de ${data.universo[data.alcance].toLocaleString("es-AR")} ${
									data.alcance === "beneficios" ? "beneficios" : "constancias"
							  } en revisión · datos de ${fmtFechaHora(data.indiceEn)}`
							: ""}
					</Typography>
					<Tooltip title="Volver a leer la base (tarda unos segundos)">
						<span>
							<IconButton
								size="small"
								aria-label="Volver a leer la base"
								onClick={() => cargar(true)}
								disabled={loading}
								sx={{ "&:hover": { bgcolor: alpha(BRAND_BLUE, 0.12) } }}
							>
								<Refresh size={16} />
							</IconButton>
						</span>
					</Tooltip>
				</Stack>
			</Paper>

			{error && !data && (
				<Alert
					severity="error"
					action={
						<Button size="small" color="inherit" onClick={() => cargar()}>
							Reintentar
						</Button>
					}
				>
					{error}
				</Alert>
			)}

			<TableContainer
				component={Paper}
				variant="outlined"
				sx={{ borderColor: headerBorder(isDark), borderRadius: 1.5, maxHeight: "calc(100dvh - 300px)", minHeight: 240 }}
			>
				<Table size="small" stickyHeader sx={{ minWidth: 1100 }}>
					<TableHead>
						<TableRow sx={headSx(isDark)}>
							<TableCell sx={{ minWidth: 260 }}>Expediente y carátula</TableCell>
							<TableCell sx={{ width: 150 }}>Prestación</TableCell>
							<TableCell sx={{ width: 90 }}>FAD</TableCell>
							<TableCell sx={{ minWidth: 200 }}>Motivo de revisión</TableCell>
							<TableCell sx={{ minWidth: 220 }}>Falta / dudoso</TableCell>
							<TableCell sx={{ width: 170 }}>Constancia</TableCell>
							<TableCell sx={{ width: 130 }}>Carga manual</TableCell>
						</TableRow>
					</TableHead>
					<TableBody>
						{loading && !docs.length
							? Array.from({ length: 8 }).map((_, i) => (
									<TableRow key={i}>
										<TableCell colSpan={colSpan}>
											<Skeleton variant="text" height={36} />
										</TableCell>
									</TableRow>
							  ))
							: docs.map((d) => (
									<TableRow
										key={d._id}
										hover
										{...clickableProps(() => setSeleccion(d._id), { asRow: true })}
										sx={{
											cursor: "pointer",
											opacity: loading ? 0.55 : 1,
											"& td": { verticalAlign: "top" },
											"&:hover": { bgcolor: alpha(BRAND_BLUE, isDark ? 0.06 : 0.03) },
										}}
									>
										<TableCell>
											<Typography variant="body2" sx={{ fontFamily: "monospace", fontWeight: 600 }}>
												{expedienteTexto(d)}
											</Typography>
											<Typography variant="body2" sx={{ wordBreak: "break-word" }}>
												{d.caratula || "—"}
											</Typography>
											<Typography variant="caption" color="text.secondary">
												{d.juzgado ? `Juzgado ${d.juzgado}` : ""}
												{d.secretaria ? ` · Sec. ${d.secretaria}` : ""}
												{d.copias > 1 ? ` · ${d.copias} copias` : ""}
												{!d.canonica ? " · copia" : ""}
											</Typography>
										</TableCell>
										<TableCell>
											<Typography variant="body2">{clases[d.clase] || d.clase}</Typography>
											{d.tipoPrestacion && (
												<Typography variant="caption" color="text.secondary" sx={{ wordBreak: "break-word" }}>
													{d.tipoPrestacion}
												</Typography>
											)}
										</TableCell>
										<TableCell sx={{ fontFamily: "monospace", fontSize: "0.75rem" }}>{d.fadMes || "—"}</TableCell>
										<TableCell>
											<Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
												{d.motivos.map((m) => (
													<MotivoChip key={m} motivo={m} isDark={isDark} />
												))}
												{!d.motivos.length && (
													<Typography variant="caption" color="text.secondary">
														{d.causas.join(" · ") || "—"}
													</Typography>
												)}
											</Stack>
										</TableCell>
										<TableCell>
											<Pendientes faltan={d.faltan} dudosos={d.dudosos} campos={campos} isDark={isDark} />
										</TableCell>
										<TableCell>
											<Typography variant="caption" sx={{ display: "block" }}>
												{d.movFecha ? d.movFecha.split("-").reverse().join("/") : "—"}
												{d.paginas.length ? ` · pág. ${rango(d.paginas)}` : ""}
											</Typography>
											{d.url && /^https?:/.test(d.url) && (
												<Link
													href={d.url}
													target="_blank"
													rel="noopener noreferrer"
													underline="hover"
													onClick={(e) => e.stopPropagation()}
													sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, fontSize: "0.75rem" }}
												>
													<ExportSquare size={13} /> PDF en el PJN
												</Link>
											)}
											<Typography variant="caption" color="text.secondary" sx={{ display: "block", fontFamily: "monospace" }}>
												{d._id.slice(-8)}
											</Typography>
										</TableCell>
										<TableCell>
											<Stack spacing={0.5} alignItems="flex-start">
												{d.revisionEstado && d.revisionEstado !== "pendiente" ? (
													<EstadoChip estado={d.revisionEstado} isDark={isDark} label="datos cargados" />
												) : (
													<Typography variant="caption" color="text.secondary">
														sin completar
													</Typography>
												)}
												{d.cargas > 0 && (
													<EstadoChip
														estado={d.cargaEstado || "pendiente"}
														isDark={isDark}
														label={`PDF nuevo: ${d.cargaEstado || "pendiente"}`}
													/>
												)}
											</Stack>
										</TableCell>
									</TableRow>
							  ))}
						{!loading && !docs.length && !error && (
							<TableRow>
								<TableCell colSpan={colSpan}>
									<Stack alignItems="center" spacing={1} sx={{ py: 4 }}>
										<Typography variant="body2" color="text.secondary">
											{hayFiltros ? "Ningún beneficio en revisión coincide con estos filtros." : "No hay beneficios en revisión."}
										</Typography>
										{hayFiltros && (
											<Button size="small" variant="outlined" onClick={limpiar}>
												Limpiar filtros
											</Button>
										)}
									</Stack>
								</TableCell>
							</TableRow>
						)}
					</TableBody>
				</Table>
			</TableContainer>
			<TablePagination
				component="div"
				count={data?.total || 0}
				page={page}
				onPageChange={(_, p) => setPage(p)}
				rowsPerPage={rowsPerPage}
				onRowsPerPageChange={(e) => {
					setRowsPerPage(parseInt(e.target.value, 10));
					setPage(0);
				}}
				rowsPerPageOptions={[25, 50, 100]}
				labelRowsPerPage="Filas"
			/>
			<CasoDrawer id={seleccion} onClose={() => setSeleccion(null)} onGuardado={() => cargar()} />
		</Stack>
	);
}

/** Páginas del PDF donde está la constancia: «3–6» si son corridas, «3, 5, 9» si no. */
export function rango(paginas: number[]): string {
	if (!paginas.length) return "";
	const xs = [...paginas].sort((a, b) => a - b);
	const corridas = xs.every((p, i) => i === 0 || p === xs[i - 1] + 1);
	return corridas && xs.length > 1 ? `${xs[0]}–${xs[xs.length - 1]}` : xs.join(", ");
}

function Pendientes({
	faltan,
	dudosos,
	campos,
	isDark,
}: {
	faltan: string[];
	dudosos: string[];
	campos: Record<string, string>;
	isDark: boolean;
}) {
	const todos = [...faltan.map((k) => ({ k, falta: true })), ...dudosos.map((k) => ({ k, falta: false }))];
	if (!todos.length)
		return (
			<Typography variant="caption" color="text.secondary">
				—
			</Typography>
		);
	const resto = todos.slice(MAX_CHIPS);
	const nombre = (k: string) => corta(campos[k] || k);
	return (
		<Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
			{todos.slice(0, MAX_CHIPS).map(({ k, falta }) => (
				<Chip
					key={`${falta ? "f" : "d"}-${k}`}
					size="small"
					variant={falta ? "filled" : "outlined"}
					label={falta ? `falta ${nombre(k)}` : `${nombre(k)} dudoso`}
					sx={{
						height: 20,
						fontSize: "0.66rem",
						...(falta
							? { bgcolor: alpha(ROJO, isDark ? 0.2 : 0.1), color: isDark ? "#FF9DA0" : "#A5262A" }
							: { borderColor: alpha(STALE_AMBER, 0.5), color: isDark ? STALE_AMBER : "#5C3D00" }),
					}}
				/>
			))}
			{!!resto.length && (
				<Tooltip title={resto.map(({ k, falta }) => (falta ? `falta ${nombre(k)}` : `${nombre(k)} dudoso`)).join(" · ")}>
					<Chip size="small" variant="outlined" label={`+${resto.length}`} sx={{ height: 20, fontSize: "0.66rem" }} />
				</Tooltip>
			)}
		</Stack>
	);
}
