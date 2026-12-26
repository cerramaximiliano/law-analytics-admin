import React, { useCallback, useEffect, useState } from "react";

// material-ui
import {
	Alert,
	Box,
	Button,
	Chip,
	CircularProgress,
	Stack,
	Switch,
	FormControlLabel,
	Table,
	TableBody,
	TableCell,
	TableContainer,
	TableHead,
	TableRow,
	TextField,
	Typography,
} from "@mui/material";
import { useSnackbar } from "notistack";

// project imports
import MainCard from "components/MainCard";
import ConfirmDialog from "components/admin/ConfirmDialog";
import {
	Acreditacion,
	ConfigCreditos,
	CuentaConCreditos,
	DetalleCreditos,
	OfertaCasos,
	PaqueteCasos,
	guardarOferta,
	acreditarCreditos,
	anularAcreditacion,
	detalleCreditos,
	listarCreditos,
} from "api/previsionalCreditos";

// Casos de liquidación previsional sueltos (prueba, 23/12/2026). El estudio paga por un enlace de Stripe y acá se le
// acreditan los casos a su cuenta. Un caso = haber de caja, reajustado y retroactivo del mismo caso.

const fecha = (v?: string | null) =>
	v ? new Date(v).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";
const mensaje = (e: any, def: string) => e?.response?.data?.message || def;

const PAQUETES = [1, 5, 10];

type Fila = { casos: string; precioUsd: string };
const FILAS_INICIALES: Fila[] = [
	{ casos: "1", precioUsd: "9" },
	{ casos: "5", precioUsd: "35" },
	{ casos: "10", precioUsd: "59" },
];
const aFilas = (p: PaqueteCasos[] | undefined, porDefecto: Fila[] = []): Fila[] =>
	p?.length ? p.map((x) => ({ casos: String(x.casos), precioUsd: String(x.precioUsd) })) : porDefecto;
const aPaquetes = (f: Fila[]): PaqueteCasos[] =>
	f
		.filter((x) => x.casos.trim() && x.precioUsd.trim())
		.map((x) => ({ casos: Number(x.casos), precioUsd: Number(x.precioUsd.replace(",", ".")) }));

const LISTAS = [
	{ clave: "defecto", nombre: "Por defecto" },
	{ clave: "free", nombre: "Gratuito" },
	{ clave: "standard", nombre: "Estándar" },
	{ clave: "pro", nombre: "Pro" },
	{ clave: "premium", nombre: "Premium" },
] as const;
type Lista = (typeof LISTAS)[number]["clave"];

/**
 * Oferta en la app. El precio se define acá: la página de pago se arma con estos importes al momento de comprar.
 * «Por defecto» vale para todos los planes; un plan con paquetes propios (guardados en su documento de planes) usa los suyos.
 */
const OfertaForm = ({ inicial, onGuardada }: { inicial: OfertaCasos; onGuardada: (o: OfertaCasos) => void }) => {
	const { enqueueSnackbar } = useSnackbar();
	const [vender, setVender] = useState(inicial.vender);
	const [lista, setLista] = useState<Lista>("defecto");
	const [filas, setFilas] = useState<Record<Lista, Fila[]>>(() => ({
		defecto: aFilas(inicial.paquetes, FILAS_INICIALES),
		free: aFilas(inicial.porPlan?.free),
		standard: aFilas(inicial.porPlan?.standard),
		pro: aFilas(inicial.porPlan?.pro),
		premium: aFilas(inicial.porPlan?.premium),
	}));
	const [producto, setProducto] = useState({
		development: inicial.stripeProductId?.development || "",
		production: inicial.stripeProductId?.production || "",
	});
	const [guardando, setGuardando] = useState(false);
	const actuales = filas[lista];
	const poner = (f: Fila[]) => setFilas((t) => ({ ...t, [lista]: f }));
	const cambiar = (i: number, campo: keyof Fila, v: string) => poner(actuales.map((x, j) => (j === i ? { ...x, [campo]: v } : x)));
	const guardar = async () => {
		setGuardando(true);
		try {
			const guardada = await guardarOferta({
				vender,
				paquetes: aPaquetes(filas.defecto),
				stripeProductId: { development: producto.development.trim(), production: producto.production.trim() },
				// Una lista vacía le quita al plan su precio propio: vuelve al de por defecto.
				porPlan: {
					free: aPaquetes(filas.free),
					standard: aPaquetes(filas.standard),
					pro: aPaquetes(filas.pro),
					premium: aPaquetes(filas.premium),
				},
			});
			onGuardada(guardada);
			enqueueSnackbar("Oferta guardada", { variant: "success" });
		} catch (e) {
			enqueueSnackbar(mensaje(e, "No se pudo guardar la oferta"), { variant: "error" });
		} finally {
			setGuardando(false);
		}
	};
	return (
		<MainCard title="Oferta y precios en la app">
			<Stack spacing={1.5}>
				<FormControlLabel
					control={<Switch checked={vender} onChange={(e) => setVender(e.target.checked)} />}
					label="Ofrecer la compra de casos en la app (aviso del pack, cálculos y Suscripción)"
				/>
				<Typography variant="caption" color="text.secondary">
					El precio se define acá, no en Stripe: un cambio rige en la compra siguiente. Apagado, los casos ya acreditados se siguen usando.
				</Typography>
				<Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
					{LISTAS.map((l) => {
						const propios = l.clave !== "defecto" && aPaquetes(filas[l.clave]).length > 0;
						return (
							<Chip
								key={l.clave}
								label={propios ? `${l.nombre} · precio propio` : l.nombre}
								color={lista === l.clave ? "primary" : "default"}
								variant={lista === l.clave ? "filled" : "outlined"}
								onClick={() => setLista(l.clave)}
								data-testid={`oferta-lista-${l.clave}`}
							/>
						);
					})}
				</Stack>
				{lista !== "defecto" && !actuales.length && (
					<Typography variant="body2" color="text.secondary">
						Este plan usa los precios por defecto. Agregá un paquete para darle un precio propio.
					</Typography>
				)}
				{actuales.map((f, i) => (
					<Stack key={i} direction="row" spacing={1.5} alignItems="center">
						<TextField
							label="Casos"
							size="small"
							type="number"
							value={f.casos}
							onChange={(e) => cambiar(i, "casos", e.target.value)}
							sx={{ width: 110 }}
						/>
						<TextField
							label="Precio (USD)"
							size="small"
							type="number"
							value={f.precioUsd}
							onChange={(e) => cambiar(i, "precioUsd", e.target.value)}
							sx={{ width: 140 }}
						/>
						<Typography variant="caption" color="text.secondary" sx={{ minWidth: 110 }}>
							{Number(f.casos) > 0 && Number(f.precioUsd) > 0 ? `USD ${(Number(f.precioUsd) / Number(f.casos)).toFixed(2)} por caso` : ""}
						</Typography>
						<Button size="small" color="error" onClick={() => poner(actuales.filter((_, j) => j !== i))}>
							Quitar
						</Button>
					</Stack>
				))}
				<Box>
					<Button size="small" disabled={actuales.length >= 6} onClick={() => poner([...actuales, { casos: "", precioUsd: "" }])}>
						Agregar paquete
					</Button>
				</Box>
				<Stack direction={{ xs: "column", md: "row" }} spacing={1.5}>
					<TextField
						label="Producto de Stripe (producción, opcional)"
						size="small"
						placeholder="prod_…"
						value={producto.production}
						onChange={(e) => setProducto((p) => ({ ...p, production: e.target.value }))}
						sx={{ flex: 1 }}
					/>
					<TextField
						label="Producto de Stripe (prueba, opcional)"
						size="small"
						placeholder="prod_…"
						value={producto.development}
						onChange={(e) => setProducto((p) => ({ ...p, development: e.target.value }))}
						sx={{ flex: 1 }}
					/>
				</Stack>
				<Typography variant="caption" color="text.secondary">
					Con el producto cargado, los cobros quedan agrupados bajo ese producto en Stripe. Sin él, cada cobro lleva su propio nombre.
				</Typography>
				<Box>
					<Button variant="contained" disabled={guardando} onClick={guardar} data-testid="oferta-guardar">
						{guardando ? "Guardando…" : "Guardar oferta"}
					</Button>
				</Box>
			</Stack>
		</MainCard>
	);
};

const PrevisionalCreditos = () => {
	const { enqueueSnackbar } = useSnackbar();
	const [cuentas, setCuentas] = useState<CuentaConCreditos[]>([]);
	const [config, setConfig] = useState<ConfigCreditos | null>(null);
	const [oferta, setOferta] = useState<OfertaCasos | null>(null);
	const [cargando, setCargando] = useState(true);
	const [error, setError] = useState<string | null>(null);

	const [email, setEmail] = useState("");
	const [cantidad, setCantidad] = useState("5");
	const [referencia, setReferencia] = useState("");
	const [nota, setNota] = useState("");
	const [guardando, setGuardando] = useState(false);

	const [detalle, setDetalle] = useState<DetalleCreditos | null>(null);
	const [buscando, setBuscando] = useState(false);
	const [aAnular, setAAnular] = useState<Acreditacion | null>(null);
	const [anulando, setAnulando] = useState(false);

	const cargar = useCallback(async () => {
		try {
			const r = await listarCreditos();
			setCuentas(r.data);
			setConfig(r.config);
			setOferta(r.oferta);
			setError(null);
		} catch (e) {
			setError(mensaje(e, "No se pudieron leer los casos acreditados"));
		} finally {
			setCargando(false);
		}
	}, []);

	useEffect(() => {
		cargar();
	}, [cargar]);

	const verCuenta = useCallback(
		async (correo: string) => {
			const c = correo.trim();
			if (!c) return;
			setBuscando(true);
			try {
				setDetalle(await detalleCreditos(c));
			} catch (e) {
				setDetalle(null);
				enqueueSnackbar(mensaje(e, "No se pudo leer la cuenta"), { variant: "error" });
			} finally {
				setBuscando(false);
			}
		},
		[enqueueSnackbar],
	);

	const cantidadNum = Number(cantidad);
	const cantidadValida = Number.isInteger(cantidadNum) && cantidadNum >= 1 && cantidadNum <= 500;

	const acreditar = async () => {
		setGuardando(true);
		try {
			await acreditarCreditos({
				email: email.trim(),
				cantidad: cantidadNum,
				referencia: referencia.trim() || undefined,
				nota: nota.trim() || undefined,
			});
			enqueueSnackbar(`${cantidadNum} ${cantidadNum === 1 ? "caso acreditado" : "casos acreditados"}`, { variant: "success" });
			setReferencia("");
			setNota("");
			await Promise.all([cargar(), verCuenta(email)]);
		} catch (e) {
			enqueueSnackbar(mensaje(e, "No se pudieron acreditar los casos"), { variant: "error" });
		} finally {
			setGuardando(false);
		}
	};

	const anular = async () => {
		if (!aAnular) return;
		setAnulando(true);
		try {
			await anularAcreditacion(aAnular._id);
			enqueueSnackbar("Acreditación anulada", { variant: "success" });
			setAAnular(null);
			await Promise.all([cargar(), detalle ? verCuenta(detalle.email) : Promise.resolve()]);
		} catch (e) {
			enqueueSnackbar(mensaje(e, "No se pudo anular la acreditación"), { variant: "error" });
		} finally {
			setAnulando(false);
		}
	};

	return (
		<Stack spacing={2.5}>
			<MainCard title="Casos de liquidación previsional (venta por caso)">
				<Stack spacing={2}>
					<Typography variant="body2" color="text.secondary">
						Un caso es el haber de caja, el haber reajustado y el retroactivo de un mismo caso, sin suscripción ni Pack Previsional. Se
						gasta cuando el cálculo da el resultado. El mismo caso se recalcula sin costo durante {config?.diasVariantes ?? 7} días; después
						gasta otro. Vencen a los {config?.mesesVigencia ?? 12} meses. No incluye Mi ANSES.
					</Typography>
					<Stack direction={{ xs: "column", md: "row" }} spacing={1.5} alignItems={{ md: "flex-start" }}>
						<TextField
							label="Correo de la cuenta"
							size="small"
							value={email}
							onChange={(e) => setEmail(e.target.value)}
							sx={{ minWidth: 280 }}
							inputProps={{ "data-testid": "creditos-email" }}
						/>
						<TextField
							label="Casos"
							size="small"
							type="number"
							value={cantidad}
							onChange={(e) => setCantidad(e.target.value)}
							error={!cantidadValida}
							helperText={!cantidadValida ? "Entre 1 y 500" : " "}
							sx={{ width: 110 }}
							inputProps={{ min: 1, max: 500, "data-testid": "creditos-cantidad" }}
						/>
						<TextField
							label="Referencia del pago (opcional)"
							size="small"
							value={referencia}
							onChange={(e) => setReferencia(e.target.value)}
							helperText="Id del pago de Stripe: evita acreditarlo dos veces"
							sx={{ minWidth: 260 }}
						/>
						<TextField label="Nota (opcional)" size="small" value={nota} onChange={(e) => setNota(e.target.value)} sx={{ minWidth: 200 }} />
					</Stack>
					<Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
						{PAQUETES.map((n) => (
							<Chip
								key={n}
								label={`${n} ${n === 1 ? "caso" : "casos"}`}
								size="small"
								variant={cantidadNum === n ? "filled" : "outlined"}
								onClick={() => setCantidad(String(n))}
							/>
						))}
						<Box sx={{ flexGrow: 1 }} />
						<Button variant="outlined" disabled={!email.trim() || buscando} onClick={() => verCuenta(email)}>
							Ver la cuenta
						</Button>
						<Button
							variant="contained"
							disabled={!email.trim() || !cantidadValida || guardando}
							onClick={acreditar}
							data-testid="creditos-acreditar"
						>
							{guardando ? "Acreditando…" : "Acreditar"}
						</Button>
					</Stack>
				</Stack>
			</MainCard>

			{detalle && (
				<MainCard title={`${detalle.email} · saldo: ${detalle.saldo} ${detalle.saldo === 1 ? "caso" : "casos"}`}>
					<Stack spacing={2}>
						<Typography variant="body2" color="text.secondary">
							{detalle.saldo > 0 ? `El vencimiento más próximo es el ${fecha(detalle.venceEl)}.` : "No tiene casos disponibles."} Casos
							usados: {detalle.usos.length}.
						</Typography>
						<TableContainer>
							<Table size="small">
								<TableHead>
									<TableRow>
										<TableCell>Acreditado el</TableCell>
										<TableCell align="right">Casos</TableCell>
										<TableCell align="right">Quedan</TableCell>
										<TableCell>Vence</TableCell>
										<TableCell>Referencia / nota</TableCell>
										<TableCell />
									</TableRow>
								</TableHead>
								<TableBody>
									{detalle.acreditaciones.map((a) => (
										<TableRow key={a._id}>
											<TableCell>{fecha(a.createdAt)}</TableCell>
											<TableCell align="right">{a.cantidad}</TableCell>
											<TableCell align="right">{a.restantes}</TableCell>
											<TableCell>{a.anuladaEl ? `Anulada el ${fecha(a.anuladaEl)}` : fecha(a.venceEl)}</TableCell>
											<TableCell>{[a.referencia, a.nota].filter(Boolean).join(" · ") || "—"}</TableCell>
											<TableCell align="right">
												{!a.anuladaEl && a.restantes > 0 && (
													<Button size="small" color="error" onClick={() => setAAnular(a)}>
														Anular
													</Button>
												)}
											</TableCell>
										</TableRow>
									))}
									{detalle.acreditaciones.length === 0 && (
										<TableRow>
											<TableCell colSpan={6}>Sin acreditaciones.</TableCell>
										</TableRow>
									)}
								</TableBody>
							</Table>
						</TableContainer>
					</Stack>
				</MainCard>
			)}

			{oferta && <OfertaForm inicial={oferta} onGuardada={setOferta} />}

			<MainCard title="Cuentas con casos acreditados" content={false}>
				{error && (
					<Alert severity="error" sx={{ m: 2 }}>
						{error}
					</Alert>
				)}
				{cargando ? (
					<Box sx={{ p: 3, textAlign: "center" }}>
						<CircularProgress size={24} />
					</Box>
				) : (
					<TableContainer>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Cuenta</TableCell>
									<TableCell align="right">Acreditados</TableCell>
									<TableCell align="right">Saldo</TableCell>
									<TableCell>Última acreditación</TableCell>
									<TableCell />
								</TableRow>
							</TableHead>
							<TableBody>
								{cuentas.map((c) => (
									<TableRow key={c.userId}>
										<TableCell>{c.email || c.userId}</TableCell>
										<TableCell align="right">{c.acreditados}</TableCell>
										<TableCell align="right">{c.saldo}</TableCell>
										<TableCell>{fecha(c.ultimaAcreditacion)}</TableCell>
										<TableCell align="right">
											{c.email && (
												<Button
													size="small"
													onClick={() => {
														setEmail(c.email as string);
														verCuenta(c.email as string);
													}}
												>
													Ver
												</Button>
											)}
										</TableCell>
									</TableRow>
								))}
								{cuentas.length === 0 && !error && (
									<TableRow>
										<TableCell colSpan={5}>Todavía no se acreditaron casos a ninguna cuenta.</TableCell>
									</TableRow>
								)}
							</TableBody>
						</Table>
					</TableContainer>
				)}
			</MainCard>

			<ConfirmDialog
				open={Boolean(aAnular)}
				title={aAnular ? `¿Anular los ${aAnular.restantes} casos que quedan de esta acreditación?` : ""}
				description="Los casos ya usados no cambian. Sirve para una carga equivocada o un pago devuelto."
				confirmLabel="Anular"
				loading={anulando}
				onConfirm={anular}
				onClose={() => setAAnular(null)}
			/>
		</Stack>
	);
};

export default PrevisionalCreditos;
