/**
 * Impacto de una caída de portal: usuarios que se quedaron sin actualización, cuándo se pusieron al día y el texto
 * listo para responderles. No envía nada: solo copia al portapapeles.
 */
import { useEffect, useState } from "react";
import {
	Alert,
	Box,
	Button,
	Chip,
	CircularProgress,
	Dialog,
	DialogActions,
	DialogContent,
	DialogTitle,
	Stack,
	Table,
	TableBody,
	TableCell,
	TableContainer,
	TableHead,
	TableRow,
	Typography,
} from "@mui/material";
import { getIncidentImpact, IncidentImpact, NormalizedIncident } from "api/portales";

const fmt = (v: string | null) =>
	v
		? new Date(v).toLocaleString("es-AR", {
				day: "2-digit",
				month: "2-digit",
				year: "2-digit",
				hour: "2-digit",
				minute: "2-digit",
				hour12: false,
				timeZone: "America/Argentina/Buenos_Aires",
		  })
		: "—";

interface Props {
	incident: NormalizedIncident | null;
	onClose: () => void;
}

export default function IncidentImpactDialog({ incident, onClose }: Props) {
	const [data, setData] = useState<IncidentImpact | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [copied, setCopied] = useState<string | null>(null);

	useEffect(() => {
		if (!incident) return;
		let vigente = true;
		setData(null);
		setError(null);
		setCopied(null);
		getIncidentImpact(incident.portal, incident.id)
			.then((d) => vigente && setData(d))
			.catch((e: any) => vigente && setError(e?.response?.data?.message || e?.message || "Error calculando el impacto"));
		return () => {
			vigente = false;
		};
	}, [incident]);

	const copy = async (key: string, text: string) => {
		try {
			await navigator.clipboard.writeText(text);
			setCopied(key);
		} catch {
			setError("No se pudo copiar al portapapeles");
		}
	};

	return (
		<Dialog open={!!incident} onClose={onClose} maxWidth="md" fullWidth>
			<DialogTitle>
				Impacto en los usuarios
				{incident && (
					<Typography variant="caption" color="text.secondary" display="block">
						{incident.portal.toUpperCase()} · {fmt(incident.startedAt)} a {incident.endedAt ? fmt(incident.endedAt) : "ahora"}
					</Typography>
				)}
			</DialogTitle>
			<DialogContent dividers>
				{error && (
					<Alert severity="error" sx={{ mb: 2 }}>
						{error}
					</Alert>
				)}
				{!data && !error && (
					<Box textAlign="center" py={4}>
						<CircularProgress size={28} />
					</Box>
				)}
				{data && (
					<Stack spacing={2}>
						<Box>
							<Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.5}>
								<Typography variant="subtitle1">Texto general</Typography>
								<Button size="small" onClick={() => copy("general", data.texto)}>
									{copied === "general" ? "Copiado" : "Copiar"}
								</Button>
							</Stack>
							<Typography variant="body2" color="text.secondary">
								{data.texto}
							</Typography>
						</Box>

						{data.sinDatos && <Alert severity="info">{data.sinDatos}</Alert>}
						{data.aviso && <Alert severity="info">{data.aviso}</Alert>}
						{!data.sinDatos && data.usuarios.length === 0 && (
							<Alert severity="success">Ningún usuario se quedó sin actualización por este incidente.</Alert>
						)}

						{data.usuarios.length > 0 && (
							<TableContainer>
								<Table size="small">
									<TableHead>
										<TableRow>
											<TableCell>Usuario</TableCell>
											<TableCell align="right">Causas</TableCell>
											<TableCell>Última antes</TableCell>
											<TableCell>Se puso al día</TableCell>
											<TableCell align="right">Sin actualizar</TableCell>
											<TableCell align="right">Respuesta</TableCell>
										</TableRow>
									</TableHead>
									<TableBody>
										{data.usuarios.map((u) => {
											const key = `${u.userId}-${u.credencial || ""}`;
											return (
												<TableRow key={key} hover>
													<TableCell>
														<Typography variant="body2">{u.nombre}</Typography>
														<Typography variant="caption" color="text.secondary">
															{u.email}
															{u.credencial ? ` · …${u.credencial}` : ""}
														</Typography>
													</TableCell>
													<TableCell align="right">{u.causas ?? "—"}</TableCell>
													<TableCell>{fmt(u.ultimaAntes)}</TableCell>
													<TableCell>
														{u.pendiente ? (
															<Chip size="small" color="error" label={u.credencialCaida ? "Clave rechazada" : "Todavía no"} />
														) : (
															fmt(u.primeraDespues)
														)}
													</TableCell>
													<TableCell align="right">{u.horasSinActualizar} h</TableCell>
													<TableCell align="right">
														<Button size="small" onClick={() => copy(key, u.texto)}>
															{copied === key ? "Copiado" : "Copiar"}
														</Button>
													</TableCell>
												</TableRow>
											);
										})}
									</TableBody>
								</Table>
							</TableContainer>
						)}

						{incident?.portal === "pjn" && (
							<Typography variant="caption" color="text.secondary">
								Cuenta las causas de credenciales vinculadas. No incluye las públicas cargadas a mano, que se leen por otra vía.
							</Typography>
						)}
					</Stack>
				)}
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Cerrar</Button>
			</DialogActions>
		</Dialog>
	);
}
