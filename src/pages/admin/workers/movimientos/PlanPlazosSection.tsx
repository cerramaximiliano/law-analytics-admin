import React, { useCallback, useEffect, useState } from "react";
import {
	Alert,
	Box,
	Button,
	Chip,
	FormControlLabel,
	Paper,
	Skeleton,
	Stack,
	Switch,
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableRow,
	TextField,
	Typography,
	alpha,
	useTheme,
} from "@mui/material";
import { Refresh } from "iconsax-react";
import { useSnackbar } from "notistack";
import UpdateMovimientosService, {
	UpdateMovimientosWorkerConfig,
	UpdatePlanConfig,
	UpdatePlanCorrida,
	UpdatePlanEstado,
} from "api/updateMovimientos";
import { BRAND_BLUE, LIVE_GREEN } from "themes/dashboardTokens";

/**
 * Plan de update por plazos entre hitos (pjn-workers-scraping,
 * src/tasks/update-plan-worker.js). Una vez por día marca las causas que
 * esperan sentencia de 1.ª instancia, sentencia de Cámara o la resolución del
 * REX y ya pasaron la mediana, el p75 o el p90 de su juzgado o Sala. El worker
 * de update las toma además de las que están en seguimiento.
 *
 * Por ahora el planificador corre solo para Seguridad Social
 * (UPDATE_PLAN_FUEROS en pm2.update-plan.config.js).
 */

const FUEROS_CON_PLAN = ["CSS"];
const FUERO_LABELS: Record<string, string> = { CIV: "Civil", CNT: "Trabajo", CSS: "Seg. Social", COM: "Comercial" };

const ETAPAS: Record<string, string> = {
	autos_sentencia: "Sentencia de 1.ª instancia",
	segunda_instancia: "Sentencia de Cámara",
	recurso_extraordinario: "Recurso extraordinario",
};
const ETAPAS_CORTAS: Record<string, string> = {
	autos_sentencia: "1.ª instancia",
	segunda_instancia: "Cámara",
	recurso_extraordinario: "REX",
	sentencia_primera: "con sentencia",
	sentencia_camara: "con sentencia de Cámara",
};

const DEFAULTS: UpdatePlanConfig = {
	enabled: false,
	cupoDiario: 200,
	ventanaMeses: 18,
	minMuestra: 30,
	repetirCadaDias: 60,
	vencerPendienteDias: 7,
	maxAntiguedadDias: 1095,
};

const CAMPOS: { key: keyof UpdatePlanConfig; label: string; ayuda: string; min: number; max: number; unidad: string }[] = [
	{
		key: "cupoDiario",
		label: "Cupo diario",
		ayuda: "Causas que el plan marca por día, repartidas entre los tramos según sus vencidas.",
		min: 0,
		max: 5000,
		unidad: "causas",
	},
	{
		key: "ventanaMeses",
		label: "Ventana de plazos",
		ayuda: "Los plazos se miden con los tramos cerrados en este período.",
		min: 3,
		max: 60,
		unidad: "meses",
	},
	{
		key: "minMuestra",
		label: "Muestra mínima",
		ayuda: "Tramos que necesita un juzgado o Sala para usar su propio plazo; si no, el del fuero.",
		min: 5,
		max: 1000,
		unidad: "tramos",
	},
	{
		key: "repetirCadaDias",
		label: "Revisión después del p90",
		ayuda: "Pasado el p90, la causa se vuelve a revisar cada tantos días.",
		min: 7,
		max: 365,
		unidad: "días",
	},
	{
		key: "vencerPendienteDias",
		label: "Liberar marcadas",
		ayuda: "Una marcada que el worker no tomó en estos días se libera.",
		min: 1,
		max: 60,
		unidad: "días",
	},
	{
		key: "maxAntiguedadDias",
		label: "Antigüedad inverosímil",
		ayuda: "Más que esto en la misma etapa suele ser una etapa mal registrada: va al final de la cola.",
		min: 90,
		max: 7300,
		unidad: "días",
	},
];

const fmtNum = (n?: number | null) => (n == null ? "—" : n.toLocaleString("es-AR"));
const fmtFecha = (d?: string) =>
	d ? new Date(d).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

function Cifra({ label, valor, nota }: { label: string; valor: React.ReactNode; nota?: string }) {
	return (
		<Box sx={{ minWidth: 130 }}>
			<Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
				{label}
			</Typography>
			<Typography variant="h4" fontWeight={700} sx={{ fontVariantNumeric: "tabular-nums" }}>
				{valor}
			</Typography>
			{nota && (
				<Typography variant="caption" color="text.secondary">
					{nota}
				</Typography>
			)}
		</Box>
	);
}

function TablaPlazos({ corrida }: { corrida: UpdatePlanCorrida }) {
	const theme = useTheme();
	return (
		<Stack spacing={2}>
			{Object.entries(corrida.plazos || {}).map(([etapa, p]) => {
				const grupos = Object.entries(p.grupos || {})
					.filter(([, g]) => g.n >= 5)
					.sort((a, b) => (Number(a[0]) || 999) - (Number(b[0]) || 999));
				return (
					<Box key={etapa}>
						<Typography variant="subtitle2" fontWeight={600} sx={{ mb: 0.5 }}>
							{ETAPAS[etapa] || etapa}{" "}
							<Typography component="span" variant="caption" color="text.secondary">
								· por {p.por === "sala" ? "Sala" : "juzgado"} · días desde que entró en la etapa
							</Typography>
						</Typography>
						<Box sx={{ overflowX: "auto" }}>
							<Table size="small" sx={{ "& td, & th": { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" } }}>
								<TableHead>
									<TableRow>
										<TableCell>{p.por === "sala" ? "Sala" : "Juzgado"}</TableCell>
										<TableCell align="right">Tramos</TableCell>
										<TableCell align="right">Mediana</TableCell>
										<TableCell align="right">p75</TableCell>
										<TableCell align="right">p90</TableCell>
									</TableRow>
								</TableHead>
								<TableBody>
									{grupos.map(([g, v]) => (
										<TableRow key={g}>
											<TableCell>{g === "0" || g === "-" ? "sin dato" : g}</TableCell>
											<TableCell align="right">{fmtNum(v.n)}</TableCell>
											<TableCell align="right">{fmtNum(v.p50)}</TableCell>
											<TableCell align="right">{fmtNum(v.p75)}</TableCell>
											<TableCell align="right">{fmtNum(v.p90)}</TableCell>
										</TableRow>
									))}
									<TableRow sx={{ "& td": { fontWeight: 600, borderTop: `1px solid ${theme.palette.divider}` } }}>
										<TableCell>Todo el fuero</TableCell>
										<TableCell align="right">{fmtNum(p.general?.n)}</TableCell>
										<TableCell align="right">{fmtNum(p.general?.p50)}</TableCell>
										<TableCell align="right">{fmtNum(p.general?.p75)}</TableCell>
										<TableCell align="right">{fmtNum(p.general?.p90)}</TableCell>
									</TableRow>
								</TableBody>
							</Table>
						</Box>
					</Box>
				);
			})}
		</Stack>
	);
}

function PlanFuero({ config, onSaved }: { config: UpdateMovimientosWorkerConfig; onSaved: (c: UpdateMovimientosWorkerConfig) => void }) {
	const theme = useTheme();
	const { enqueueSnackbar } = useSnackbar();
	const plan: UpdatePlanConfig = { ...DEFAULTS, ...(config.plan || {}) };
	const [local, setLocal] = useState<Partial<UpdatePlanConfig>>({});
	const [saving, setSaving] = useState(false);
	const [estado, setEstado] = useState<UpdatePlanEstado | null>(null);
	const [cargandoEstado, setCargandoEstado] = useState(true);
	const [verPlazos, setVerPlazos] = useState(false);

	const merged = { ...plan, ...local };
	const dirty = Object.keys(local).length > 0;
	const corrida = plan.ultimaCorrida || null;
	const fueraDeRango = CAMPOS.some((c) => {
		const v = merged[c.key] as number | undefined;
		return v == null || Number.isNaN(v) || v < c.min || v > c.max;
	});

	const cargarEstado = useCallback(async () => {
		setCargandoEstado(true);
		try {
			setEstado(await UpdateMovimientosService.getPlanEstado(config.fuero));
		} catch {
			setEstado(null);
		} finally {
			setCargandoEstado(false);
		}
	}, [config.fuero]);

	useEffect(() => {
		cargarEstado();
	}, [cargarEstado]);

	async function guardar() {
		setSaving(true);
		try {
			onSaved(await UpdateMovimientosService.updatePlan(config._id, local));
			setLocal({});
			enqueueSnackbar(`Plan de ${FUERO_LABELS[config.fuero] || config.fuero} guardado`, { variant: "success" });
		} catch (e: any) {
			enqueueSnackbar(e?.response?.data?.error || "Error al guardar el plan", { variant: "error" });
		} finally {
			setSaving(false);
		}
	}

	const acento = merged.enabled ? LIVE_GREEN : theme.palette.text.disabled;

	return (
		<Paper variant="outlined" sx={{ borderRadius: 2, borderColor: alpha(acento, 0.35), p: 2 }}>
			<Stack spacing={2}>
				<Stack direction="row" justifyContent="space-between" alignItems="flex-start" flexWrap="wrap" gap={1}>
					<Box>
						<Typography variant="h5" fontWeight={700}>
							{FUERO_LABELS[config.fuero] || config.fuero}
						</Typography>
						<Typography variant="body2" color="text.secondary" sx={{ maxWidth: 680 }}>
							Todos los días a las 5:00 marca las causas que esperan sentencia de 1.ª instancia, de Cámara o la resolución del recurso
							extraordinario y ya pasaron la mediana, el p75 o el p90 de su juzgado o Sala. El worker las actualiza además de las que están
							en seguimiento, y no las deja en seguimiento.
						</Typography>
					</Box>
					<FormControlLabel
						sx={{ mr: 0 }}
						control={
							<Switch checked={merged.enabled} onChange={(e) => setLocal((p) => ({ ...p, enabled: e.target.checked }))} color="success" />
						}
						label={
							<Typography variant="body2" fontWeight={600} color={merged.enabled ? "success.main" : "text.secondary"}>
								{merged.enabled ? "Prendido" : "Apagado"}
							</Typography>
						}
					/>
				</Stack>

				{/* Cola en vivo */}
				<Box>
					<Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
						<Typography variant="subtitle1" fontWeight={600}>
							Cola
						</Typography>
						<Button size="small" startIcon={<Refresh size={14} />} onClick={cargarEstado} disabled={cargandoEstado}>
							Actualizar
						</Button>
					</Stack>
					{cargandoEstado ? (
						<Skeleton variant="rounded" height={64} />
					) : !estado ? (
						<Alert severity="warning">No se pudo leer la cola del plan.</Alert>
					) : (
						<Stack direction="row" spacing={3} flexWrap="wrap" useFlexGap>
							<Cifra
								label="Marcadas sin procesar"
								valor={fmtNum(estado.pendientes)}
								nota={Object.entries(estado.pendientesPorEtapa)
									.map(([e, n]) => `${ETAPAS_CORTAS[e] || e} ${fmtNum(n)}`)
									.join(" · ")}
							/>
							<Cifra label="Procesadas 24 h" valor={fmtNum(estado.hechas24h)} />
							<Cifra
								label="Procesadas 7 días"
								valor={fmtNum(estado.hechas7d)}
								nota={`${fmtNum(estado.conNovedad7d)} con movimientos nuevos`}
							/>
							<Cifra label="Liberadas 7 días" valor={fmtNum(estado.liberadas7d)} nota="el worker no llegó a tomarlas" />
						</Stack>
					)}
				</Box>

				{/* Última corrida del planificador */}
				<Box>
					<Typography variant="subtitle1" fontWeight={600} sx={{ mb: 1 }}>
						Última corrida
					</Typography>
					{!corrida ? (
						<Typography variant="body2" color="text.secondary">
							Todavía no corrió con el plan prendido.
						</Typography>
					) : (
						<Stack spacing={1.5}>
							<Typography variant="body2" color="text.secondary">
								{fmtFecha(corrida.at)} · {fmtNum(corrida.candidatas)} causas en los tres tramos, <b>{fmtNum(corrida.vencidas)}</b> con el
								plazo vencido · marcó <b>{fmtNum(corrida.marcadas)}</b> (cupo {fmtNum(corrida.cupo)}) · plazos de{" "}
								{fmtNum(corrida.segmentos)} tramos cerrados desde {fmtFecha(corrida.ventanaDesde).slice(0, 10)}
							</Typography>
							<Box sx={{ overflowX: "auto" }}>
								<Table size="small" sx={{ "& td, & th": { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" } }}>
									<TableHead>
										<TableRow>
											<TableCell>Tramo</TableCell>
											<TableCell align="right">Vencidas</TableCell>
											<TableCell align="right">Más de {Math.round((merged.maxAntiguedadDias || 1095) / 365)} años</TableCell>
											<TableCell align="right">Cupo</TableCell>
											<TableCell align="right">Marcadas</TableCell>
										</TableRow>
									</TableHead>
									<TableBody>
										{Object.entries(corrida.porEtapa || {}).map(([e, v]) => (
											<TableRow key={e}>
												<TableCell>{ETAPAS[e] || e}</TableCell>
												<TableCell align="right">{fmtNum(v.vencidas)}</TableCell>
												<TableCell align="right">{fmtNum(v.antiguas)}</TableCell>
												<TableCell align="right">{fmtNum(v.cupo)}</TableCell>
												<TableCell align="right">{fmtNum(v.marcadas)}</TableCell>
											</TableRow>
										))}
									</TableBody>
								</Table>
							</Box>
							<Box>
								<Chip
									size="small"
									variant="outlined"
									label={verPlazos ? "Ocultar plazos por juzgado y Sala" : "Ver plazos por juzgado y Sala"}
									onClick={() => setVerPlazos((v) => !v)}
									sx={{ color: BRAND_BLUE, borderColor: alpha(BRAND_BLUE, 0.4) }}
								/>
							</Box>
							{verPlazos && <TablaPlazos corrida={corrida} />}
						</Stack>
					)}
				</Box>

				{/* Procesadas recientes */}
				{estado && estado.ultimasHechas.length > 0 && (
					<Box>
						<Typography variant="subtitle1" fontWeight={600} sx={{ mb: 1 }}>
							Últimas procesadas
						</Typography>
						<Box sx={{ overflowX: "auto" }}>
							<Table size="small" sx={{ "& td, & th": { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" } }}>
								<TableHead>
									<TableRow>
										<TableCell>Causa</TableCell>
										<TableCell>Tramo</TableCell>
										<TableCell>Grupo</TableCell>
										<TableCell align="right">Días en la etapa</TableCell>
										<TableCell align="right">Movimientos nuevos</TableCell>
										<TableCell>Etapa ahora</TableCell>
										<TableCell>Procesada</TableCell>
									</TableRow>
								</TableHead>
								<TableBody>
									{estado.ultimasHechas.map((c) => (
										<TableRow key={c._id}>
											<TableCell title={c.caratula}>{c.causa}</TableCell>
											<TableCell>{ETAPAS_CORTAS[c.etapaPlan || ""] || c.etapaPlan}</TableCell>
											<TableCell>{(c.grupo || "").replace("juzgado:", "Juzg. ").replace("sala:", "Sala ")}</TableCell>
											<TableCell align="right">{fmtNum(c.transcurridos)}</TableCell>
											<TableCell align="right">{fmtNum(c.movimientosNuevos)}</TableCell>
											<TableCell>{ETAPAS_CORTAS[c.etapaActual || ""] || c.etapaActual || "—"}</TableCell>
											<TableCell>{fmtFecha(c.hechoAt)}</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</Box>
					</Box>
				)}

				{/* Parámetros */}
				<Box>
					<Typography variant="subtitle1" fontWeight={600} sx={{ mb: 0.5 }}>
						Parámetros
					</Typography>
					{CAMPOS.map((c, i) => {
						const v = merged[c.key] as number | undefined;
						const malo = v == null || Number.isNaN(v) || v < c.min || v > c.max;
						return (
							<Stack
								key={c.key}
								direction={{ xs: "column", sm: "row" }}
								alignItems={{ sm: "center" }}
								spacing={{ xs: 0.75, sm: 2 }}
								sx={{ py: 1.25, borderBottom: i === CAMPOS.length - 1 ? "none" : `1px solid ${alpha(theme.palette.divider, 0.7)}` }}
							>
								<Box sx={{ flex: 1, minWidth: 0 }}>
									<Typography variant="body2" fontWeight={500}>
										{c.label}
									</Typography>
									<Typography variant="caption" color="text.secondary" sx={{ display: "block", lineHeight: 1.35 }}>
										{c.ayuda}
									</Typography>
								</Box>
								<TextField
									size="small"
									type="number"
									value={v ?? ""}
									error={malo}
									helperText={malo ? `entre ${c.min} y ${c.max}` : c.unidad}
									inputProps={{ min: c.min, max: c.max }}
									onChange={(e) => setLocal((p) => ({ ...p, [c.key]: e.target.value === "" ? undefined : Number(e.target.value) }))}
									sx={{ width: { xs: "100%", sm: 160 } }}
								/>
							</Stack>
						);
					})}
				</Box>

				<Stack direction="row" spacing={1} justifyContent="flex-end">
					<Button disabled={!dirty || saving} onClick={() => setLocal({})}>
						Descartar
					</Button>
					<Button variant="contained" disabled={!dirty || saving || fueraDeRango} onClick={guardar}>
						{saving ? "Guardando…" : "Guardar"}
					</Button>
				</Stack>
			</Stack>
		</Paper>
	);
}

export default function PlanPlazosSection({
	workers,
	onSaved,
}: {
	workers: UpdateMovimientosWorkerConfig[];
	onSaved: (c: UpdateMovimientosWorkerConfig) => void;
}) {
	const conPlan = workers.filter((w) => FUEROS_CON_PLAN.includes(w.fuero));
	if (conPlan.length === 0) {
		return <Alert severity="info">No hay configuración de worker para los fueros con plan ({FUEROS_CON_PLAN.join(", ")}).</Alert>;
	}
	return (
		<Stack spacing={2}>
			{conPlan.map((w) => (
				<PlanFuero key={w._id} config={w} onSaved={onSaved} />
			))}
		</Stack>
	);
}
