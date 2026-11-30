import { useCallback, useEffect, useState } from "react";
import {
	Box,
	ButtonBase,
	FormControlLabel,
	IconButton,
	Paper,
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
	Tooltip,
	Typography,
	alpha,
	useTheme,
} from "@mui/material";
import { Refresh } from "iconsax-react";
import { useSnackbar } from "notistack";
import HcRelevamientoService, { ClaveConcepto, ConceptoListItem, ConceptoMedido, GrupoLista, ListaConceptos } from "api/hcRelevamiento";
import { BRAND_BLUE, STALE_AMBER, headerBorder } from "themes/dashboardTokens";
import { EstadoChip, GRIS, ROJO, fmtNum, headSx } from "./comun";
import CasoDrawer from "./CasoDrawer";
import { clickableProps } from "utils/a11y";

// Listados que quedaron anotados al cerrar el haber de caja: se vuelven a mirar cuando haya más datos (recibos, más
// constancias). El concepto que se muestra en la tabla es el que define cada listado.
const CONCEPTO_DE: Record<string, ClaveConcepto> = {
	minimo3786: "haberAlMinimo",
	sinTope201511: "descuentoMaximo",
	moratoriaSinComplemento: "haberAlMinimo",
	minimoSin82: "haberAlMinimo",
	minimoDistinto: "haberAlMinimo",
	maximoDistinto: "descuentoMaximo",
	zonaDistinta: "zonaAustral",
};

const GRUPOS: { id: GrupoLista; titulo: string; color: string }[] = [
	{ id: "apartamiento", titulo: "Apartamientos de ANSES anotados", color: BRAND_BLUE },
	{ id: "sinExplicar", titulo: "Sin explicar", color: STALE_AMBER },
	{ id: "diferencia", titulo: "Diferencias que quedan", color: ROJO },
];

const ESTADO_CONCEPTO: Record<string, string> = {
	ok: "Cierra",
	menos3786: "Mínimo − $ 37,86",
	distinto: "Distinto",
	soloMotor: "Solo el motor",
	soloImpreso: "Solo impreso",
	sinTope201511: "Sin tope",
};

const LECTURA: Record<string, string> = {
	total: "El bruto impreso sale del total más la obra social: los renglones leídos no suman",
	obraSocial: "El bruto impreso sale de la obra social (3 % del haber): los renglones leídos no suman",
};

const mono = { fontFamily: "monospace", fontSize: "0.75rem" } as const;

export default function ConceptosTab() {
	const theme = useTheme();
	const isDark = theme.palette.mode === "dark";
	const { enqueueSnackbar } = useSnackbar();

	const [listas, setListas] = useState<ListaConceptos[]>([]);
	const [lista, setLista] = useState("minimo3786");
	const [soloBase, setSoloBase] = useState(true);
	const [docs, setDocs] = useState<ConceptoListItem[]>([]);
	const [total, setTotal] = useState(0);
	const [page, setPage] = useState(0);
	const [rowsPerPage, setRowsPerPage] = useState(25);
	const [loading, setLoading] = useState(false);
	const [seleccion, setSeleccion] = useState<string | null>(null);

	const cargar = useCallback(async () => {
		try {
			setLoading(true);
			const res = await HcRelevamientoService.listConceptos({ lista, soloBase, page: page + 1, limit: rowsPerPage });
			setListas(res.listas);
			setDocs(res.docs);
			setTotal(res.total);
		} catch (err: any) {
			enqueueSnackbar(err?.response?.data?.message || "Error cargando los listados", { variant: "error" });
		} finally {
			setLoading(false);
		}
	}, [lista, soloBase, page, rowsPerPage, enqueueSnackbar]);

	useEffect(() => {
		cargar();
	}, [cargar]);

	const actual = listas.find((l) => l.id === lista);
	const clave = CONCEPTO_DE[lista] || "haberAlMinimo";

	return (
		<Stack spacing={2}>
			<Paper variant="outlined" sx={{ p: 2, borderColor: headerBorder(isDark), borderRadius: 1.5 }}>
				<Stack direction="row" justifyContent="space-between" alignItems="flex-start" gap={1.5} flexWrap="wrap">
					<Typography variant="body2" color="text.secondary" sx={{ maxWidth: 720 }}>
						Constancias donde zona austral, complemento al mínimo o descuento por máximo no coinciden con el motor, o coinciden con un
						apartamiento de ANSES que no tiene norma. El motor no cambia por ellas: quedan acá para volver a mirarlas con recibos o más
						constancias.
					</Typography>
					<Stack direction="row" alignItems="center" spacing={0.5}>
						<FormControlLabel
							control={
								<Switch
									size="small"
									checked={soloBase}
									onChange={(e) => {
										setSoloBase(e.target.checked);
										setPage(0);
									}}
								/>
							}
							label={<Typography variant="caption">Solo con PBU, PC y PAP cerradas</Typography>}
						/>
						<Tooltip title="Refrescar">
							<IconButton
								size="small"
								onClick={cargar}
								disabled={loading}
								aria-label="Refrescar"
								sx={{ "&:hover": { bgcolor: alpha(BRAND_BLUE, 0.12) } }}
							>
								<Refresh size={16} />
							</IconButton>
						</Tooltip>
					</Stack>
				</Stack>

				<Stack spacing={1.5} sx={{ mt: 2 }}>
					{GRUPOS.map((g) => {
						const delGrupo = listas.filter((l) => l.grupo === g.id);
						if (!delGrupo.length) return null;
						return (
							<Box key={g.id}>
								<Typography
									variant="caption"
									sx={{ fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", color: "text.secondary" }}
								>
									{g.titulo}
								</Typography>
								<Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 0.75 }}>
									{delGrupo.map((l) => {
										const activo = l.id === lista;
										return (
											<ButtonBase
												key={l.id}
												onClick={() => {
													setLista(l.id);
													setPage(0);
												}}
												aria-pressed={activo}
												sx={{
													px: 1.5,
													py: 1,
													borderRadius: 1.5,
													textAlign: "left",
													border: `1px solid ${activo ? g.color : headerBorder(isDark)}`,
													bgcolor: activo ? alpha(g.color, isDark ? 0.16 : 0.08) : "transparent",
													"&:hover": { bgcolor: alpha(g.color, isDark ? 0.12 : 0.06) },
													"&:focus-visible": { outline: `2px solid ${g.color}`, outlineOffset: 2 },
												}}
											>
												<Stack direction="row" spacing={1.25} alignItems="baseline">
													<Typography variant="h5" sx={{ fontVariantNumeric: "tabular-nums" }}>
														{l.n.toLocaleString("es-AR")}
													</Typography>
													<Typography variant="body2">{l.titulo}</Typography>
												</Stack>
											</ButtonBase>
										);
									})}
								</Stack>
							</Box>
						);
					})}
					{!listas.length && loading && <Skeleton variant="rounded" height={120} />}
				</Stack>

				{actual && (
					<Typography variant="body2" sx={{ mt: 2, maxWidth: 860 }}>
						{actual.descripcion}
					</Typography>
				)}
			</Paper>

			<TableContainer
				component={Paper}
				variant="outlined"
				sx={{ borderColor: headerBorder(isDark), borderRadius: 1.5, maxHeight: "calc(100dvh - 300px)", minHeight: 240 }}
			>
				<Table size="small" stickyHeader>
					<TableHead>
						<TableRow sx={headSx(isDark)}>
							<TableCell sx={{ width: 130 }}>Expediente</TableCell>
							<TableCell sx={{ width: 84 }}>Mes</TableCell>
							<TableCell sx={{ width: 84 }}>Acuerdo</TableCell>
							<TableCell sx={{ width: 84 }}>Alta</TableCell>
							<TableCell>Prestación</TableCell>
							<TableCell align="right" sx={{ width: 60 }}>
								Años
							</TableCell>
							<TableCell align="right" sx={{ width: 120 }}>
								Impreso
							</TableCell>
							<TableCell align="right" sx={{ width: 120 }}>
								Motor
							</TableCell>
							<TableCell align="right" sx={{ width: 110 }}>
								Diferencia
							</TableCell>
							<TableCell sx={{ width: 150 }}>Concepto</TableCell>
							<TableCell sx={{ width: 110 }}>Caso</TableCell>
						</TableRow>
					</TableHead>
					<TableBody>
						{loading
							? Array.from({ length: 8 }).map((_, i) => (
									<TableRow key={i}>
										<TableCell colSpan={11}>
											<Skeleton variant="text" height={28} />
										</TableCell>
									</TableRow>
							  ))
							: docs.map((d) => {
									const c: ConceptoMedido | undefined = d.conceptos?.[clave];
									const dif = c ? Math.round((c.motor - c.impreso) * 100) / 100 : null;
									return (
										<TableRow
											key={d._id}
											hover
											{...clickableProps(() => setSeleccion(d._id), { asRow: true })}
											sx={{ cursor: "pointer", "&:hover": { bgcolor: alpha(BRAND_BLUE, isDark ? 0.06 : 0.03) } }}
										>
											<TableCell sx={mono}>{d.causaNumber ? `CSS ${d.causaNumber}/${d.causaYear}` : "—"}</TableCell>
											<TableCell sx={mono}>{c?.mes || "—"}</TableCell>
											<TableCell sx={mono}>{d.acuerdoMes || "—"}</TableCell>
											<TableCell sx={mono}>{d.altaMes || "—"}</TableCell>
											<TableCell sx={{ fontSize: "0.75rem" }}>
												{d.tipoPrestacion || "—"}
												{d.moratoria && !/MORAT/i.test(d.tipoPrestacion || "") ? " · moratoria" : ""}
											</TableCell>
											<TableCell align="right" sx={mono}>
												{d.anios ?? "—"}
											</TableCell>
											<TableCell align="right" sx={mono}>
												{c ? (
													c.lectura ? (
														<Tooltip title={`${LECTURA[c.lectura]} (${fmtNum(c.renglones)})`}>
															<span>{fmtNum(c.impreso)} *</span>
														</Tooltip>
													) : (
														fmtNum(c.impreso)
													)
												) : (
													"—"
												)}
											</TableCell>
											<TableCell align="right" sx={mono}>
												{c ? fmtNum(c.motor) : "—"}
											</TableCell>
											<TableCell align="right" sx={{ ...mono, color: dif ? (Math.abs(dif) < 0.005 ? GRIS : "text.primary") : GRIS }}>
												{dif === null ? "—" : `${dif > 0 ? "+" : dif < 0 ? "−" : ""}${fmtNum(Math.abs(dif))}`}
											</TableCell>
											<TableCell sx={{ fontSize: "0.75rem" }}>{c ? ESTADO_CONCEPTO[c.estado] || c.estado : "—"}</TableCell>
											<TableCell>
												<EstadoChip estado={d.estado} isDark={isDark} />
											</TableCell>
										</TableRow>
									);
							  })}
						{!loading && !docs.length && (
							<TableRow>
								<TableCell colSpan={11}>
									<Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: "center" }}>
										{soloBase
											? "Ninguna constancia de este listado tiene PBU, PC y PAP cerradas. Apagá el filtro para ver las que están en revisión."
											: "Sin constancias en este listado"}
									</Typography>
								</TableCell>
							</TableRow>
						)}
					</TableBody>
				</Table>
			</TableContainer>
			<Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap">
				<Typography variant="caption" color="text.secondary">
					Diferencia = motor − impreso. El asterisco marca un impreso tomado del total de la hoja y no de sus renglones.
				</Typography>
				<TablePagination
					component="div"
					count={total}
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
			</Stack>
			<CasoDrawer id={seleccion} onClose={() => setSeleccion(null)} onGuardado={cargar} />
		</Stack>
	);
}
