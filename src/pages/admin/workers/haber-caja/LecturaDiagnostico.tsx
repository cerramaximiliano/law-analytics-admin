import { Box, Chip, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography, alpha } from "@mui/material";
import { CampoLectura, DiagnosticoLectura, ESTADO_CAMPO_LABEL, EstadoCampo } from "api/hcRelevamiento";
import { BRAND_BLUE, LIVE_GREEN, STALE_AMBER, headerBorder } from "themes/dashboardTokens";
import { GRIS, ROJO, fmtNum, headSx } from "./comun";

const COLOR: Record<EstadoCampo, string> = { leido: LIVE_GREEN, dudoso: STALE_AMBER, falta: ROJO, corregido: BRAND_BLUE, no_aplica: GRIS };
const GRUPOS: [CampoLectura["grupo"], string][] = [
	["fechas", "Fechas"],
	["prestacion", "Prestación"],
	["tiempos", "Tiempos de servicio"],
	["impresos", "Importes impresos"],
];

function texto(v: CampoLectura["valor"]): string {
	if (v === null || v === undefined || v === "") return "—";
	if (typeof v === "boolean") return v ? "sí" : "no";
	if (typeof v === "number") return fmtNum(v);
	return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split("-").reverse().join("/") : v;
}

export function EstadoCampoChip({ estado, isDark }: { estado: EstadoCampo; isDark: boolean }) {
	const c = COLOR[estado];
	const oscuro = estado === "dudoso" ? "#5C3D00" : estado === "falta" ? "#A5262A" : estado === "leido" ? "#146C2E" : undefined;
	return (
		<Chip
			size="small"
			label={ESTADO_CAMPO_LABEL[estado]}
			sx={{
				height: 20,
				fontSize: "0.66rem",
				fontWeight: 600,
				bgcolor: alpha(c, isDark ? 0.18 : 0.12),
				color: isDark ? c : oscuro || c,
				border: `1px solid ${alpha(c, 0.35)}`,
			}}
		/>
	);
}

/** Lo leído de la constancia campo por campo: qué se extrajo, qué es dudoso y qué falta, con el motivo. */
export default function LecturaDiagnostico({ dg, isDark }: { dg: DiagnosticoLectura; isDark: boolean }) {
	const { filas, categorias, conceptos } = dg.bloques;
	const bloques: { nombre: string; estado: EstadoCampo; valor: string; motivo: string }[] = [
		{
			nombre: "Filas de remuneraciones",
			estado: filas.estado,
			valor: filas.corregidas
				? `${filas.corregidas} filas cargadas a mano`
				: `${filas.leidas ?? 0}${filas.esperadas ? ` de ${filas.esperadas}` : ""} filas${
						filas.suma !== null ? ` · suma ${fmtNum(filas.suma)} / impresa ${fmtNum(filas.sumaImpresa)}` : ""
				  }`,
			motivo: [
				...filas.motivos,
				filas.huecos.length ? `meses sin fila: ${filas.huecos.slice(0, 24).join(", ")}${filas.huecos.length > 24 ? "…" : ""}` : "",
				filas.dudosas.length ? `filas dudosas: ${filas.dudosas.slice(0, 24).join(", ")}${filas.dudosas.length > 24 ? "…" : ""}` : "",
			]
				.filter(Boolean)
				.join(" · "),
		},
		{
			nombre: "Categorías de autónomos",
			estado: categorias.estado,
			valor: categorias.corregidas
				? `${categorias.corregidas} categorías cargadas a mano`
				: `${categorias.leidas ?? 0} renglones${
						categorias.suma !== null ? ` · suma ${fmtNum(categorias.suma)} / impresa ${fmtNum(categorias.sumaImpresa)}` : ""
				  }`,
			motivo: categorias.motivos.join(" · "),
		},
		...(["mensual", "retroactivo"] as const).map((k) => ({
			nombre: `Conceptos liquidados (${k})`,
			estado: conceptos[k].estado,
			valor: `${conceptos[k].n ?? 0} conceptos${
				conceptos[k].impreso !== null ? ` · suma ${fmtNum(conceptos[k].calculado)} / total impreso ${fmtNum(conceptos[k].impreso)}` : ""
			}`,
			motivo: conceptos[k].motivo || "",
		})),
	];
	const celdaMotivo = { fontSize: "0.75rem", color: "text.secondary" };

	return (
		<Box>
			<Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 1 }}>
				{(
					[
						["falta", dg.resumen.faltan],
						["dudoso", dg.resumen.dudosos],
						["leido", dg.resumen.leidos],
						["corregido", dg.resumen.corregidos],
					] as [EstadoCampo, number][]
				)
					.filter(([, n]) => n > 0)
					.map(([e, n]) => (
						<Stack key={e} direction="row" spacing={0.5} alignItems="center">
							<EstadoCampoChip estado={e} isDark={isDark} />
							<Typography variant="caption" sx={{ fontFamily: "monospace" }}>
								{n}
							</Typography>
						</Stack>
					))}
			</Stack>
			<Paper variant="outlined" sx={{ borderColor: headerBorder(isDark), overflowX: "auto" }}>
				<Table size="small" sx={{ minWidth: 640, tableLayout: "fixed" }}>
					<TableHead>
						<TableRow sx={headSx(isDark)}>
							<TableCell sx={{ width: "30%" }}>Dato</TableCell>
							<TableCell sx={{ width: "24%" }}>Leído</TableCell>
							<TableCell sx={{ width: 140 }}>Estado</TableCell>
							<TableCell>Por qué</TableCell>
						</TableRow>
					</TableHead>
					<TableBody>
						{GRUPOS.map(([g, titulo]) => {
							const cs = dg.campos.filter((c) => c.grupo === g && c.estado !== "no_aplica");
							if (!cs.length) return null;
							return [
								<TableRow key={g}>
									<TableCell colSpan={4} sx={{ fontWeight: 700, fontSize: "0.72rem", bgcolor: alpha(BRAND_BLUE, isDark ? 0.05 : 0.025) }}>
										{titulo}
									</TableCell>
								</TableRow>,
								...cs.map((c) => (
									<TableRow key={c.clave}>
										<TableCell sx={{ fontSize: "0.8rem" }}>
											{c.etiqueta}
											{c.requerido && c.estado === "falta" ? " *" : ""}
										</TableCell>
										<TableCell sx={{ fontFamily: "monospace", fontSize: "0.8rem", wordBreak: "break-word" }}>
											{texto(c.valor)}
											{c.estado === "corregido" && (
												<Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 0.75 }}>
													(leído: {texto(c.leido ?? null)})
												</Typography>
											)}
										</TableCell>
										<TableCell>
											<EstadoCampoChip estado={c.estado} isDark={isDark} />
										</TableCell>
										<TableCell sx={celdaMotivo}>
											{[c.motivo, c.evaluador && c.evaluador !== c.motivo ? `Evaluador: ${c.evaluador}` : ""].filter(Boolean).join(" · ")}
										</TableCell>
									</TableRow>
								)),
							];
						})}
						<TableRow>
							<TableCell colSpan={4} sx={{ fontWeight: 700, fontSize: "0.72rem", bgcolor: alpha(BRAND_BLUE, isDark ? 0.05 : 0.025) }}>
								Tablas de la constancia
							</TableCell>
						</TableRow>
						{bloques
							.filter((b) => b.estado !== "no_aplica")
							.map((b) => (
								<TableRow key={b.nombre}>
									<TableCell sx={{ fontSize: "0.8rem" }}>{b.nombre}</TableCell>
									<TableCell sx={{ fontFamily: "monospace", fontSize: "0.8rem" }}>{b.valor}</TableCell>
									<TableCell>
										<EstadoCampoChip estado={b.estado} isDark={isDark} />
									</TableCell>
									<TableCell sx={celdaMotivo}>{b.motivo}</TableCell>
								</TableRow>
							))}
					</TableBody>
				</Table>
			</Paper>
			<Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.75 }}>
				* Sin este dato el evaluador no puede juzgar el caso. Lo dudoso y lo que falta se completa en «Corrección manual», más abajo; la
				lectura original no se pisa.
			</Typography>
		</Box>
	);
}
