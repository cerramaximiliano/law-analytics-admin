/**
 * Estudio de posts sociales
 * =========================
 * Genera posts para Instagram / Facebook a partir de un prompt.
 *
 * El flujo es: prompt -> Claude devuelve JSON estructurado -> plantilla HTML
 * fija -> render headless a PNG. El modelo aporta el copy; la plantilla aporta
 * el diseno, asi que todo post sale on-brand por construccion.
 *
 * La imagen no se persiste: es derivada del JSON y se regenera siempre. Eso
 * permite rehacer el catalogo entero si cambia un token de marca.
 *
 * Backend: la-marketing-service, /api/social/* (via mktAxios).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

// material-ui
import {
	Accordion,
	AccordionDetails,
	AccordionSummary,
	Alert,
	Box,
	Button,
	Checkbox,
	Chip,
	CircularProgress,
	Dialog,
	DialogActions,
	DialogContent,
	DialogTitle,
	Divider,
	FormControl,
	FormControlLabel,
	Grid,
	IconButton,
	InputAdornment,
	InputLabel,
	MenuItem,
	Select,
	Stack,
	Tab,
	Table,
	TableBody,
	TableCell,
	TableContainer,
	TablePagination,
	TableHead,
	TableRow,
	Tabs,
	TextField,
	Tooltip,
	Typography,
} from "@mui/material";

// third-party
import { useSnackbar } from "notistack";
import {
	Add,
	ArrowDown2,
	ClipboardText,
	Copy,
	DocumentDownload,
	Gallery,
	Magicpen,
	Refresh,
	TickCircle,
	Trash,
	VideoPlay,
} from "iconsax-react";

// project imports
import MainCard from "components/MainCard";
import { useTabIndexParam } from "hooks/useTabParam";
import { clickableProps } from "utils/a11y";
import MetaPublicarPanel from "./MetaPublicarPanel";
import {
	guardarMediaPost,
	getProgresoRender,
	getMediaPost,
	borrarMediaPost,
	type MediaPost,
	type ProgresoRender,
	ContenidoPost,
	FormatoId,
	FormatoInfo,
	SocialPost,
	TemplateId,
	TemplateInfo,
	EstiloInfo,
	ComposicionInfo,
	PieInfo,
	VarianteFormato,
	VideoResponse,
	AnimacionInfo,
	AudioInfo,
	ClipInfo,
	DestinoMeta,
	EstadoPost,
	OrdenPosts,
	createPost,
	deletePost,
	downloadImage,
	duplicatePost,
	generateContent,
	generateCaption,
	getAudios,
	getClips,
	getHealth,
	getTemplates,
	listPosts,
	renderAllFormats,
	renderContent,
	renderVideo,
	renderVideoSavedPost,
	downloadVideo,
	updatePost,
} from "api/socialPosts";
import { formatBytes, formatNumber } from "utils/format";

// ==============================|| HELPERS ||============================== //

const ESTADO_COLOR: Record<string, "default" | "info" | "success" | "warning"> = {
	borrador: "default",
	aprobado: "info",
	programado: "warning",
	publicado: "success",
};

/**
 * Estado por red de un post en Meta, para el listado: un post puede estar
 * publicado en Facebook y programado para Instagram a la vez, y el chip de
 * estado general no alcanza para contarlo.
 */
const RedesMeta = ({ post }: { post: SocialPost }) => {
	const pub = post.publicacion;
	const redes: { id: DestinoMeta; label: string; publicadoId?: string | null; url?: string }[] = [
		{
			id: "facebook",
			label: "FB",
			publicadoId: pub?.facebookPostId,
			url: pub?.facebookPostId ? `https://www.facebook.com/${pub.facebookPostId}` : undefined,
		},
		{ id: "instagram", label: "IG", publicadoId: pub?.instagramMediaId },
	];
	const chips = redes
		.map((r) => {
			if (r.publicadoId) {
				return { key: r.id, label: `${r.label} ✓`, color: "success" as const, tip: `Publicado en ${r.id}`, url: r.url };
			}
			const enDestinos = (post.destinos || []).includes(r.id);
			if (!enDestinos) return null;
			if (post.estado === "programado" && post.programadoPara) {
				return { key: r.id, label: `${r.label} ${fmtDate(post.programadoPara)}`, color: "warning" as const, tip: `Programado en ${r.id}` };
			}
			if (pub?.estado === "error" || pub?.estado === "parcial") {
				return { key: r.id, label: `${r.label} ✗`, color: "error" as const, tip: pub?.error || `Falló en ${r.id}` };
			}
			if (pub?.estado === "publicando") {
				return { key: r.id, label: `${r.label} …`, color: "info" as const, tip: `Publicando en ${r.id}` };
			}
			return null;
		})
		.filter(Boolean) as { key: string; label: string; color: "success" | "warning" | "error" | "info"; tip: string; url?: string }[];
	// Promoción paga (campaña de Meta creada desde el panel).
	const promo = post.promocion;
	if (promo?.campaignId) {
		const est = promo.estado || "pausada";
		chips.push({
			key: "ads",
			label: `📣 Ads ${est}`,
			color: est === "activa" ? "success" : est === "finalizada" ? "info" : "warning",
			tip: `Campaña de Meta (${promo.objetivo === "interaccion" ? "interacción" : "tráfico"}) · ARS ${
				promo.presupuestoDiarioARS ?? "?"
			}/día · ${promo.dias ?? "?"} días`,
			url: `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=880272417776246&selected_campaign_ids=${promo.campaignId}`,
		});
	}
	if (!chips.length) return null;
	return (
		<Stack direction="row" spacing={0.5} sx={{ mt: 0.5 }} flexWrap="wrap" useFlexGap>
			{chips.map((c) => (
				<Tooltip key={c.key} title={c.tip}>
					<Chip
						size="small"
						variant="filled"
						color={c.color}
						label={c.label}
						component={c.url ? "a" : "div"}
						href={c.url}
						target={c.url ? "_blank" : undefined}
						clickable={Boolean(c.url)}
						sx={{ height: 20, "& .MuiChip-label": { px: 0.75, fontSize: 11 } }}
					/>
				</Tooltip>
			))}
		</Stack>
	);
};

const fmtDate = (iso: string) => (iso ? new Date(iso).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" }) : "—");

/** Campos que son arrays de strings simples (chips, tools, hashtags). */
const isStringArrayField = (schemaType: string | undefined) => schemaType === "array";

/** Contenido inicial vacio derivado del schema de la plantilla. */
const emptyContent = (tpl: TemplateInfo): ContenidoPost => {
	const out: ContenidoPost = {};
	for (const [field, def] of Object.entries(tpl.schema.properties || {})) {
		if (def.type === "array" && def.items?.properties) {
			// Arranca con el mínimo que la plantilla exige, así el post nuevo ya
			// pasa la validación sin que haya que adivinar cuántas filas faltan.
			const min = tpl.rangos?.[field]?.[0] ?? 2;
			const vacia = Object.fromEntries(Object.keys(def.items.properties).map((k) => [k, ""]));
			out[field] = Array.from({ length: min }, () => ({ ...vacia }));
		} else if (isStringArrayField(def.type)) out[field] = [];
		else out[field] = "";
	}
	return out;
};

// ==============================|| EDITOR DE CAMPOS ||============================== //

/**
 * Campos editables derivados del schema de una plantilla.
 * Lo comparten el estudio y el modal de duplicado, para que editar el
 * contenido sea la misma experiencia en los dos lugares.
 */
const CamposPlantilla = ({
	tpl,
	contenido,
	setCampo,
}: {
	tpl: TemplateInfo;
	contenido: ContenidoPost;
	setCampo: (field: string, value: unknown) => void;
}) => {
	const props = tpl.schema.properties || {};

	return (
		<>
			{Object.entries(props).map(([field, def]) => {
				const limite = tpl.limits?.[field];
				const value = contenido[field];

				// Arrays de objetos (slides del carrusel, pasos del tutorial, items de
				// integraciones). Se arma desde el schema en vez de por nombre de campo:
				// con la rama atada a "slides", el tutorial y las integraciones no se
				// podían editar desde acá aunque el backend los aceptara.
				if (def.type === "array" && def.items?.properties) {
					const subcampos = Object.entries(def.items.properties);
					const filas = Array.isArray(value) ? (value as Array<Record<string, string>>) : [];
					const [min, max] = tpl.rangos?.[field] || [1, 10];
					const vacia = Object.fromEntries(subcampos.map(([k]) => [k, ""]));
					const actualizar = (i: number, k: string, v: string) =>
						setCampo(
							field,
							filas.map((fila, idx) => (idx === i ? { ...fila, [k]: v } : fila)),
						);
					// El límite por subcampo viene en la descripción del schema, que es
					// donde el backend ya lo declara ("Maximo 46 caracteres.").
					const limiteDe = (desc?: string) => {
						const m = desc?.match(/[Mm]aximo (\d+) caracteres/);
						return m ? Number(m[1]) : undefined;
					};

					return (
						<Box key={field} sx={{ mt: 1 }}>
							<Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
								<Typography variant="subtitle2" sx={{ textTransform: "capitalize" }}>
									{field} ({filas.length}/{max})
								</Typography>
								<Button
									size="small"
									startIcon={<Add size={16} />}
									disabled={filas.length >= max}
									onClick={() => setCampo(field, [...filas, vacia])}
								>
									Agregar
								</Button>
							</Stack>
							<Stack spacing={1.5}>
								{filas.map((fila, i) => (
									<MainCard key={i} content={false} sx={{ p: 1.5 }}>
										<Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }} flexWrap="wrap" useFlexGap>
											<Typography variant="caption" color="text.secondary">
												{i + 1}
											</Typography>
											<IconButton aria-label="Eliminar fila"
												size="small"
												disabled={filas.length <= min}
												onClick={() =>
													setCampo(
														field,
														filas.filter((_, idx) => idx !== i),
													)
												}
											>
												<Trash size={16} />
											</IconButton>
										</Stack>
										<Stack spacing={1}>
											{subcampos.map(([k, sub]) => {
												const v = fila[k] || "";
												const max = limiteDe(sub.description);
												return sub.enum ? (
													<TextField
														key={k}
														select
														size="small"
														label={k}
														fullWidth
														value={v}
														onChange={(e) => actualizar(i, k, e.target.value)}
													>
														{sub.enum.map((op) => (
															<MenuItem key={op} value={op}>
																{op}
															</MenuItem>
														))}
													</TextField>
												) : (
													<TextField
														key={k}
														size="small"
														label={k}
														fullWidth
														multiline={!!max && max > 60}
														value={v}
														error={!!max && v.length > max}
														helperText={max ? `${v.length}/${max}` : sub.description}
														onChange={(e) => actualizar(i, k, e.target.value)}
													/>
												);
											})}
										</Stack>
									</MainCard>
								))}
							</Stack>
						</Box>
					);
				}

				// Arrays simples: se editan como lista separada por comas.
				if (isStringArrayField(def.type)) {
					const arr = Array.isArray(value) ? (value as string[]) : [];
					return (
						<TextField
							key={field}
							label={field}
							fullWidth
							size="small"
							value={arr.join(", ")}
							helperText={def.description || "Separá los items con comas"}
							onChange={(e) =>
								setCampo(
									field,
									e.target.value
										.split(",")
										.map((s) => s.trim())
										.filter(Boolean),
								)
							}
						/>
					);
				}

				const str = typeof value === "string" ? value : "";
				const excedido = Boolean(limite && str.length > limite);
				const largo = str.length > 90;

				return (
					<TextField
						key={field}
						label={field}
						fullWidth
						size="small"
						multiline={largo}
						minRows={largo ? 2 : undefined}
						value={str}
						error={excedido}
						helperText={limite ? `${str.length}/${limite}` : def.description}
						onChange={(e) => setCampo(field, e.target.value)}
					/>
				);
			})}
		</>
	);
};

// Slugs del tab en la URL (?tab=...). El orden fija el índice de cada <Tab>.
const TAB_SLUGS = ["estudio", "guardados"] as const;

// ==============================|| PAGINA ||============================== //

const SocialStudio = () => {
	const { enqueueSnackbar } = useSnackbar();

	// --- catalogo y estado del servicio
	const [templates, setTemplates] = useState<TemplateInfo[]>([]);
	const [formats, setFormats] = useState<FormatoInfo[]>([]);
	const [health, setHealth] = useState<{ renderer: boolean; claude: boolean } | null>(null);
	const [loadingCatalogo, setLoadingCatalogo] = useState(true);

	// --- estudio
	// El tab vive en la URL (?tab=guardados): sobrevive al refresh y deja la
	// vista compartible, igual que el resto del panel.
	const [tab, setTab] = useTabIndexParam("tab", TAB_SLUGS);
	const [templateId, setTemplateId] = useState<TemplateId>("novedad");
	const [formato, setFormato] = useState<FormatoId>("feed45");
	const [prompt, setPrompt] = useState("");
	const [contenido, setContenido] = useState<ContenidoPost>({});
	const [warnings, setWarnings] = useState<string[]>([]);
	const [generando, setGenerando] = useState(false);
	const [renderizando, setRenderizando] = useState(false);
	const [images, setImages] = useState<string[]>([]);
	const [titulo, setTitulo] = useState("");
	const [caption, setCaption] = useState("");
	const [guardando, setGuardando] = useState(false);
	// Variantes: el mismo contenido renderizado en los 4 formatos de una pasada.
	const [variantes, setVariantes] = useState<VarianteFormato[]>([]);
	const [generandoVariantes, setGenerandoVariantes] = useState(false);
	// Formato del video. Story y Reel comparten medidas pero no zonas seguras:
	// en Reels la interfaz tapa abajo y a la derecha, y una story se corta cada
	// 15s, así que para un tutorial largo el destino real es Reel.
	const [formatoVideo, setFormatoVideo] = useState<FormatoId>("reel");

	// --- video (1080x1920)
	const [animacion, setAnimacion] = useState("entrada");
	// Clips de marca (loaders SVG de la app) antes y después del post. "" = sin clip.
	const [clips, setClips] = useState<ClipInfo[]>([]);
	const [introClip, setIntroClip] = useState<string>("");
	const [cierreClip, setCierreClip] = useState<string>("");
	// Frase del clip de cierre con texto (logo-cta). Vacía = la del clip («Probala gratis»). Se guarda con el post.
	const [cierreTexto, setCierreTexto] = useState<string>("");
	// Música embebida en el mp4. "" = video mudo.
	const [audios, setAudios] = useState<AudioInfo[]>([]);
	const [audioPista, setAudioPista] = useState<string>("");
	// Duración del video. "" = automática (la del ritmo de la plantilla o de la
	// animación). El tope es 90s, el mismo del renderer.
	const [duracionVideo, setDuracionVideo] = useState<string>("");
	// Confirmación de reemplazo de piezas ya guardadas en S3. La API responde 409
	// con requiereConfirmacion; acá se guarda lo pendiente para reintentar.
	const [confirmarReemplazo, setConfirmarReemplazo] = useState<{
		postId: string;
		existente: { imagenes: number; video: boolean; actualizadoEn?: string };
		/** Piezas a reintentar si vienen de fuera del Studio (tabla de Guardados). */
		otras?: { imagenes?: string[]; video?: string; formato?: FormatoId; duracionMs?: number; portadaMs?: number };
	} | null>(null);
	const [guardandoPiezas, setGuardandoPiezas] = useState(false);
	// Progreso del render de video: la espera puede ser de minutos y un spinner
	// solo no dice nada. Se sondea mientras hay un video en curso.
	const [progresoRender, setProgresoRender] = useState<ProgresoRender | null>(null);
	// Estilo visual: transversal a las plantillas. "" = el que trae la plantilla.
	const [estilo, setEstilo] = useState<string>("");
	const [estilos, setEstilos] = useState<EstiloInfo[]>([]);
	const [composicion, setComposicion] = useState<string>("");
	const [composiciones, setComposiciones] = useState<ComposicionInfo[]>([]);
	// Dónde va el pie de marca. Eje aparte de la composición: centrar el
	// contenido no debería obligar a que el logo viaje con él.
	const [pie, setPie] = useState<string>("");
	const [pies, setPies] = useState<PieInfo[]>([]);
	const [video, setVideo] = useState<VideoResponse | null>(null);
	const [generandoVideo, setGenerandoVideo] = useState(false);
	const [editandoId, setEditandoId] = useState<string | null>(null);
	// Estado (borrador/aprobado/publicado) del post abierto, para cambiarlo desde el editor.
	const [estadoPost, setEstadoPost] = useState<EstadoPost | null>(null);
	const [cambiandoEstado, setCambiandoEstado] = useState(false);

	// --- guardados
	const [posts, setPosts] = useState<SocialPost[]>([]);
	// El backend ya pagina (page + limit y devuelve total); la vista pedía 50 de
	// una y los volcaba todos, sin decir que había un tope.
	const [postsTotal, setPostsTotal] = useState(0);
	const [postsPage, setPostsPage] = useState(0);
	const [postsRowsPerPage, setPostsRowsPerPage] = useState(10);
	const [loadingPosts, setLoadingPosts] = useState(false);
	// Filtros tipados del listado: "" = sin filtro (todas/todos).
	const [filtroPlantilla, setFiltroPlantilla] = useState<TemplateId | "">("");
	const [filtroEstado, setFiltroEstado] = useState<EstadoPost | "">("");
	const [ordenPosts, setOrdenPosts] = useState<OrdenPosts>("recientes");
	// Filtro local: posts con campaña de Meta (promocion.campaignId).
	const [soloPromocionados, setSoloPromocionados] = useState(false);
	// El orden no filtra: no cambia QUÉ posts hay, solo en qué secuencia salen.
	const hayFiltros = Boolean(filtroPlantilla || filtroEstado);
	const limpiarFiltros = () => {
		setFiltroPlantilla("");
		setFiltroEstado("");
		setPostsPage(0);
	};
	const [aBorrar, setABorrar] = useState<SocialPost | null>(null);
	// Visor de las piezas guardadas de un post (se abre desde la miniatura de la
	// tabla). Las URLs vienen firmadas y vencen, así que se piden al abrir.
	const [piezasDe, setPiezasDe] = useState<SocialPost | null>(null);
	const [piezas, setPiezas] = useState<MediaPost | null>(null);
	const [cargandoPiezas, setCargandoPiezas] = useState(false);
	// Video de un post guardado, sin pasar por el estudio.
	const [videoPost, setVideoPost] = useState<{ post: SocialPost; video: VideoResponse | null } | null>(null);
	const [generandoVideoPost, setGenerandoVideoPost] = useState(false);
	// El renderer atiende los videos de a uno. Si se dispara otro mientras hay
	// uno en curso queda esperando sin que la pantalla lo explique, así que se
	// bloquean las dos entradas --estudio y tabla-- con un único estado.
	const videoEnCurso = generandoVideo || generandoVideoPost;
	// El estado se refleja recién en el próximo render, así que un doble clic
	// rápido alcanza para disparar dos pedidos antes de que el botón se
	// deshabilite. La ref se actualiza en el acto.
	const videoEnVuelo = useRef(false);
	// Al abrir un post, cambiar la plantilla dispara el efecto de reset de más
	// abajo, que borra editandoId/estilo/composición. Esta ref le avisa al efecto
	// que se saltee ESE reset (los valores los pone handleAbrirPost). Se activa
	// solo si la plantilla realmente cambia, que es cuando el efecto va a correr.
	const abriendoPost = useRef(false);
	const [generandoCaption, setGenerandoCaption] = useState(false);

	// --- duplicado (series recurrentes: UMA mes a mes, indices, etc.)
	const [aDuplicar, setADuplicar] = useState<SocialPost | null>(null);
	const [contenidoDup, setContenidoDup] = useState<ContenidoPost>({});
	const [tituloDup, setTituloDup] = useState("");
	const [duplicando, setDuplicando] = useState(false);

	const tplActual = useMemo(() => templates.find((t) => t.id === templateId) || null, [templates, templateId]);
	const animsDisponibles = useMemo<AnimacionInfo[]>(() => tplActual?.animaciones || [], [tplActual]);

	/**
	 * Qué animación va a usar realmente un post. Los guardados antes de que
	 * existieran las transiciones tienen "entrada", que en una plantilla
	 * multi-slide ya no aplica: el backend cae a la transición por defecto, y
	 * acá se muestra esa, no la que quedó grabada.
	 */
	const animacionEfectiva = useCallback(
		(post: SocialPost) => {
			const disponibles = templates.find((t) => t.id === post.templateId)?.animaciones || [];
			if (!disponibles.length) return post.animacion || "entrada";
			const guardada = disponibles.find((a) => a.id === post.animacion);
			return (guardada || disponibles[0]).id;
		},
		[templates],
	);

	const fmtActual = useMemo(() => formats.find((f) => f.id === formato) || null, [formats, formato]);

	// Limites de caracteres excedidos, calculados en vivo sobre lo que se edita.
	const excesos = useMemo(() => {
		if (!tplActual) return [] as string[];
		const out: string[] = [];
		for (const [field, max] of Object.entries(tplActual.limits || {})) {
			const value = contenido[field];
			if (typeof value === "string" && value.length > max) {
				out.push(`"${field}": ${value.length}/${max} caracteres`);
			}
		}
		return out;
	}, [tplActual, contenido]);

	// --- carga inicial
	useEffect(() => {
		let cancelado = false;
		(async () => {
			try {
				const [cat, hp, cl, au] = await Promise.all([
					getTemplates(),
					getHealth().catch(() => null),
					getClips().catch(() => []),
					getAudios().catch(() => []),
				]);
				if (cancelado) return;
				setTemplates(cat.templates);
				setFormats(cat.formats);
				setEstilos(cat.estilos || []);
				setComposiciones(cat.composiciones || []);
				setPies(cat.pies || []);
				setFormato(cat.defaultFormat);
				setClips(cl);
				setAudios(au);
				if (hp) setHealth({ renderer: hp.renderer.online, claude: hp.claudeConfigurado });
			} catch (err: any) {
				if (!cancelado) enqueueSnackbar(err?.response?.data?.error || "No se pudo cargar el catálogo de plantillas", { variant: "error" });
			} finally {
				if (!cancelado) setLoadingCatalogo(false);
			}
		})();
		return () => {
			cancelado = true;
		};
	}, [enqueueSnackbar]);

	// Al cambiar de plantilla, resetear el contenido a la forma de la nueva.
	useEffect(() => {
		if (!tplActual) return;
		// Abrir un post no debe resetear nada: handleAbrirPost ya cargó los
		// valores del post, incluida la plantilla.
		if (abriendoPost.current) {
			abriendoPost.current = false;
			return;
		}
		setContenido(emptyContent(tplActual));
		setImages([]);
		setVariantes([]);
		setVideo(null);
		setEstilo("");
		setComposicion("");
		setWarnings([]);
		setEditandoId(null);
	}, [tplActual]);

	useEffect(() => {
		if (animsDisponibles.length && !animsDisponibles.some((a) => a.id === animacion)) {
			setAnimacion(animsDisponibles[0].id);
		}
	}, [animsDisponibles, animacion]);

	const cargarPosts = useCallback(async () => {
		setLoadingPosts(true);
		try {
			const res = await listPosts({
				page: postsPage + 1,
				limit: postsRowsPerPage,
				templateId: filtroPlantilla || undefined,
				estado: filtroEstado || undefined,
				orden: ordenPosts,
			});
			setPosts(res.posts);
			setPostsTotal(res.total);
		} catch (err: any) {
			enqueueSnackbar(err?.response?.data?.error || "No se pudieron cargar los posts", { variant: "error" });
		} finally {
			setLoadingPosts(false);
		}
	}, [enqueueSnackbar, filtroPlantilla, filtroEstado, ordenPosts, postsPage, postsRowsPerPage]);

	useEffect(() => {
		if (tab === 1) cargarPosts();
	}, [tab, cargarPosts]);

	// --- acciones
	const handleGenerar = async () => {
		if (!prompt.trim()) {
			enqueueSnackbar("Escribí un prompt antes de generar", { variant: "warning" });
			return;
		}
		setGenerando(true);
		try {
			const res = await generateContent({ templateId, prompt: prompt.trim() });
			setContenido(res.contenido);
			setWarnings(res.warnings);
			setImages([]);
			if (!titulo) setTitulo(prompt.trim().slice(0, 80));
			enqueueSnackbar(`Contenido generado (${res.usage.outputTokens} tokens)`, { variant: "success" });
		} catch (err: any) {
			enqueueSnackbar(err?.response?.data?.error || "Falló la generación", { variant: "error" });
		} finally {
			setGenerando(false);
		}
	};

	const handleRenderizar = async () => {
		setRenderizando(true);
		try {
			const res = await renderContent({
				templateId,
				contenido,
				formato,
				estilo: estilo || undefined,
				composicion: composicion || undefined,
				pie: pie || undefined,
			});
			setImages(res.images);
			enqueueSnackbar(`Render listo en ${res.ms} ms`, { variant: "success" });
		} catch (err: any) {
			const data = err?.response?.data;
			if (data?.validationErrors?.length) {
				setWarnings(data.validationErrors);
				enqueueSnackbar("El contenido no pasa la validación de la plantilla", { variant: "warning" });
			} else {
				enqueueSnackbar(data?.error || "Falló el render", { variant: "error" });
			}
		} finally {
			setRenderizando(false);
		}
	};

	// Genera las 4 variantes de una sola vez. Cada formato ajusta su escala
	// tipografica y su zona segura, asi que no es la misma imagen recortada:
	// es el mismo contenido re-maquetado.
	const handleVariantes = async () => {
		setGenerandoVariantes(true);
		try {
			const res = await renderAllFormats({
				templateId,
				contenido,
				estilo: estilo || undefined,
				composicion: composicion || undefined,
				pie: pie || undefined,
			});
			setVariantes(res);
			const fallidos = res.filter((v) => v.error);
			if (fallidos.length) {
				enqueueSnackbar(`${fallidos.length} formato(s) fallaron: ${fallidos.map((f) => f.label).join(", ")}`, { variant: "warning" });
			} else {
				enqueueSnackbar(`${res.length} variantes generadas`, { variant: "success" });
			}
		} catch (err: any) {
			const data = err?.response?.data;
			if (data?.validationErrors?.length) setWarnings(data.validationErrors);
			enqueueSnackbar(data?.error || "No se pudieron generar las variantes", { variant: "error" });
		} finally {
			setGenerandoVariantes(false);
		}
	};

	/** Descarga todas las imagenes de todas las variantes generadas. */
	const handleDescargarTodo = () => {
		let n = 0;
		for (const v of variantes) {
			(v.images || []).forEach((img, i) => {
				const sufijo = (v.images || []).length > 1 ? `-${i + 1}` : "";
				downloadImage(img, `${templateId}-${v.formato}${sufijo}`);
				n++;
			});
		}
		enqueueSnackbar(`${n} archivo(s) descargados`, { variant: "success" });
	};

	const handleVerPiezas = async (post: SocialPost) => {
		setPiezasDe(post);
		setPiezas(null);
		setCargandoPiezas(true);
		try {
			setPiezas(await getMediaPost(post._id));
		} catch {
			enqueueSnackbar("No se pudieron cargar las piezas guardadas", { variant: "error" });
			setPiezasDe(null);
		} finally {
			setCargandoPiezas(false);
		}
	};

	const handleBorrarPiezas = async () => {
		if (!piezasDe) return;
		try {
			const r = await borrarMediaPost(piezasDe._id);
			enqueueSnackbar(`Piezas eliminadas (${r.borrados} archivo/s)`, { variant: "success" });
			setPiezasDe(null);
			cargarPosts();
		} catch {
			enqueueSnackbar("No se pudieron eliminar", { variant: "error" });
		}
	};

	// Sondeo del progreso mientras se renderiza un video (propio o de un post
	// guardado). Se apaga solo al terminar; un fallo del sondeo no interrumpe.
	useEffect(() => {
		if (!videoEnCurso && !generandoVariantes) {
			setProgresoRender(null);
			return;
		}
		let vivo = true;
		const tick = async () => {
			try {
				const p = await getProgresoRender();
				if (vivo) setProgresoRender(p.activo || p.variantes?.activo ? p : null);
			} catch {
				/* sin progreso: queda el spinner */
			}
		};
		tick();
		const id = setInterval(tick, 2500);
		return () => {
			vivo = false;
			clearInterval(id);
		};
	}, [videoEnCurso, generandoVariantes]);

	const handleVideo = async () => {
		if (videoEnVuelo.current) return;
		videoEnVuelo.current = true;
		setGenerandoVideo(true);
		setVideo(null);
		try {
			const r = await renderVideo({
				templateId,
				contenido,
				animacion,
				formato: formatoVideo,
				estilo: estilo || undefined,
				composicion: composicion || undefined,
				pie: pie || undefined,
				intro: introClip || undefined,
				cierre: cierreClip || undefined,
				cierreTexto: cierreTexto.trim() || undefined,
				audio: audioPista || undefined,
				duracionSeg: duracionVideo ? Number(duracionVideo) : undefined,
			});
			setVideo(r);
			enqueueSnackbar(`Video listo: ${r.frames} frames en ${formatNumber(r.ms / 1000, 0)}s`, { variant: "success" });
		} catch (err: any) {
			const data = err?.response?.data;
			if (data?.validationErrors?.length) setWarnings(data.validationErrors);
			enqueueSnackbar(data?.error || "No se pudo generar el video", { variant: "error" });
		} finally {
			videoEnVuelo.current = false;
			setGenerandoVideo(false);
		}
	};

	const copiarCaption = async (texto: string) => {
		const limpio = (texto || "").trim();
		if (!limpio) {
			enqueueSnackbar("No hay caption para copiar", { variant: "warning" });
			return;
		}
		try {
			// navigator.clipboard requiere contexto seguro (https), que el panel tiene.
			await navigator.clipboard.writeText(limpio);
			enqueueSnackbar("Caption copiado al portapapeles", { variant: "success" });
		} catch {
			enqueueSnackbar("No se pudo copiar automáticamente", { variant: "error" });
		}
	};

	const handleCaptionIA = async () => {
		try {
			setGenerandoCaption(true);
			// El caption ya viene cerrado desde la API con "Link in BIO" y los
			// hashtags dentro del texto (services/social/captionCierre). Antes se
			// pegaban acá; hacerlo de nuevo los duplicaría.
			const r = await generateCaption({ templateId, contenido });
			setCaption(r.caption);
			enqueueSnackbar("Caption generado", { variant: "success" });
		} catch (err: any) {
			enqueueSnackbar(err?.response?.data?.error || "No se pudo generar el caption", { variant: "error" });
		} finally {
			setGenerandoCaption(false);
		}
	};

	/**
	 * Sube al post las piezas que están en pantalla (PNGs y/o MP4). Devuelve
	 * "confirmar" si el post ya tenía piezas: la API pide confirmación explícita
	 * antes de pisarlas.
	 */
	const persistirPiezas = async (
		postId: string,
		reemplazar = false,
		// Piezas de otro origen: el video renderizado desde la tabla de Guardados
		// no pasa por el estado del Studio.
		otras?: { imagenes?: string[]; video?: string; formato?: FormatoId; duracionMs?: number; portadaMs?: number },
	): Promise<"ok" | "confirmar" | "nada" | "error"> => {
		// "Generar variantes" llena `variantes` y no `images`. Se archivan TODOS
		// los formatos generados, no solo el que se está viendo: rehacerlos
		// después cuesta un render por formato.
		const conImagenes = variantes.filter((v) => (v.images || []).length > 0);
		const lote = otras
			? undefined
			: conImagenes.length > 0
			? conImagenes.map((v) => ({ formato: v.formato as FormatoId, imagenes: v.images as string[] }))
			: undefined;
		const imgs = otras ? otras.imagenes || [] : lote ? [] : images;
		const vid = otras ? otras.video : video?.video;
		if (imgs.length === 0 && !lote && !vid) return "nada";
		setGuardandoPiezas(true);
		try {
			await guardarMediaPost(postId, {
				imagenes: imgs.length > 0 ? imgs : undefined,
				variantes: lote,
				video: vid,
				formato: otras?.formato ?? formato,
				duracionMs: otras?.duracionMs ?? video?.duracionMs,
				portadaMs: otras?.portadaMs ?? video?.portadaMs,
				reemplazar: reemplazar || undefined,
			});
			const cuantas = lote ? lote.reduce((a, v) => a + v.imagenes.length, 0) : imgs.length;
			const detalle = lote ? ` en ${lote.length} formato${lote.length > 1 ? "s" : ""}` : "";
			enqueueSnackbar(
				`Piezas guardadas: ${cuantas > 0 ? `${cuantas} imagen(es)${detalle}` : ""}${cuantas > 0 && vid ? " + " : ""}${vid ? "video" : ""}`,
				{ variant: "success" },
			);
			return "ok";
		} catch (err: any) {
			const data = err?.response?.data;
			if (data?.requiereConfirmacion) {
				setConfirmarReemplazo({ postId, existente: data.existente, otras });
				return "confirmar";
			}
			enqueueSnackbar(data?.error || "No se pudieron guardar las piezas", { variant: "error" });
			return "error";
		} finally {
			setGuardandoPiezas(false);
		}
	};

	const handleGuardar = async () => {
		if (!titulo.trim()) {
			enqueueSnackbar("Poné un título para identificar el post", { variant: "warning" });
			return;
		}
		setGuardando(true);
		try {
			if (editandoId) {
				await updatePost(editandoId, {
					titulo: titulo.trim(),
					formato,
					contenido,
					caption,
					animacion,
					cierreTexto: cierreTexto.trim() || null,
					estilo: estilo || null,
					composicion: composicion || null,
					pie: pie || null,
				});
				enqueueSnackbar("Post actualizado", { variant: "success" });
				await persistirPiezas(editandoId);
			} else {
				const creado = await createPost({
					titulo: titulo.trim(),
					templateId,
					formato,
					prompt,
					contenido,
					caption,
					animacion,
					cierreTexto: cierreTexto.trim() || undefined,
					estilo: estilo || undefined,
					composicion: composicion || undefined,
					pie: pie || undefined,
				});
				setEditandoId(creado._id);
				setEstadoPost(creado.estado);
				enqueueSnackbar("Post guardado", { variant: "success" });
				await persistirPiezas(creado._id);
			}
		} catch (err: any) {
			const data = err?.response?.data;
			if (data?.validationErrors?.length) setWarnings(data.validationErrors);
			enqueueSnackbar(data?.error || "No se pudo guardar", { variant: "error" });
		} finally {
			setGuardando(false);
		}
	};

	const handleAbrirPost = (post: SocialPost) => {
		// Si la plantilla cambia, el efecto de reset va a correr: se le pide que
		// se saltee para no pisar lo que cargamos acá.
		if (post.templateId !== templateId) abriendoPost.current = true;
		setTemplateId(post.templateId);
		setFormato(post.formato);
		setPrompt(post.prompt || "");
		setTitulo(post.titulo);
		setCaption(post.caption || "");
		if (post.animacion) setAnimacion(post.animacion);
		setEstilo(post.estilo || "");
		setComposicion(post.composicion || "");
		setPie(post.pie || "");
		setCierreTexto(post.cierreTexto || "");
		setContenido(post.contenido);
		setEditandoId(post._id);
		setEstadoPost(post.estado);
		setImages([]);
		setWarnings([]);
		setTab(0);
	};

	// Genera el video de un post guardado usando la animación que el post tiene
	// grabada: el flujo mensual es duplicar, cambiar datos y pedir el video.
	const handleCambiarEstado = async (nuevo: EstadoPost) => {
		if (!editandoId || nuevo === estadoPost) return;
		setCambiandoEstado(true);
		try {
			const p = await updatePost(editandoId, { estado: nuevo });
			setEstadoPost(p.estado);
			enqueueSnackbar(nuevo === "publicado" ? "Marcado como publicado" : `Estado: ${nuevo}`, { variant: "success" });
			cargarPosts();
		} catch (err: any) {
			enqueueSnackbar(err?.response?.data?.error || "No se pudo cambiar el estado", { variant: "error" });
		} finally {
			setCambiandoEstado(false);
		}
	};

	const handleTogglePublicado = async (post: SocialPost) => {
		const nuevo = post.estado === "publicado" ? "borrador" : "publicado";
		try {
			await updatePost(post._id, { estado: nuevo });
			enqueueSnackbar(nuevo === "publicado" ? "Marcado como publicado" : "Vuelto a borrador", { variant: "success" });
			cargarPosts();
		} catch (err: any) {
			enqueueSnackbar(err?.response?.data?.error || "No se pudo cambiar el estado", { variant: "error" });
		}
	};

	const handleVideoDePost = async (post: SocialPost) => {
		if (videoEnVuelo.current) return;
		videoEnVuelo.current = true;
		setVideoPost({ post, video: null });
		setGenerandoVideoPost(true);
		try {
			// Los clips elegidos en el estudio aplican también al video de un post
			// guardado: son un ajuste de render, no algo que se persista en el post.
			const r = await renderVideoSavedPost(post._id, {
				formato: formatoVideo,
				intro: introClip || undefined,
				cierre: cierreClip || undefined,
				audio: audioPista || undefined,
			});
			setVideoPost({ post, video: r });
		} catch (err: any) {
			enqueueSnackbar(err?.response?.data?.error || "No se pudo generar el video", { variant: "error" });
			setVideoPost(null);
		} finally {
			videoEnVuelo.current = false;
			setGenerandoVideoPost(false);
		}
	};

	const handleBorrar = async () => {
		if (!aBorrar) return;
		try {
			await deletePost(aBorrar._id);
			enqueueSnackbar("Post eliminado", { variant: "success" });
			if (editandoId === aBorrar._id) setEditandoId(null);
			cargarPosts();
		} catch (err: any) {
			enqueueSnackbar(err?.response?.data?.error || "No se pudo eliminar", { variant: "error" });
		} finally {
			setABorrar(null);
		}
	};

	// Abre el modal precargado con el contenido del original. El usuario pisa
	// solo los campos que cambian; el resto se hereda.
	const handleAbrirDuplicar = (post: SocialPost) => {
		setADuplicar(post);
		setContenidoDup({ ...post.contenido });
		setTituloDup(`${post.titulo} (copia)`);
	};

	const handleDuplicar = async () => {
		if (!aDuplicar) return;
		setDuplicando(true);
		try {
			const copia = await duplicatePost(aDuplicar._id, {
				contenido: contenidoDup,
				titulo: tituloDup.trim() || undefined,
			});
			enqueueSnackbar(`Duplicado creado: ${copia.titulo}`, { variant: "success" });
			setADuplicar(null);
			cargarPosts();
		} catch (err: any) {
			const data = err?.response?.data;
			if (data?.validationErrors?.length) {
				enqueueSnackbar(data.validationErrors[0], { variant: "warning" });
			} else {
				enqueueSnackbar(data?.error || "No se pudo duplicar", { variant: "error" });
			}
		} finally {
			setDuplicando(false);
		}
	};

	const handleNuevo = () => {
		if (tplActual) setContenido(emptyContent(tplActual));
		setPrompt("");
		setTitulo("");
		setCaption("");
		setImages([]);
		setVariantes([]);
		setVideo(null);
		setEstilo("");
		setComposicion("");
		setWarnings([]);
		setEditandoId(null);
		setEstadoPost(null);
		setCierreTexto("");
	};

	const setCampo = (field: string, value: unknown) => setContenido((prev) => ({ ...prev, [field]: value }));

	if (loadingCatalogo) {
		return (
			<MainCard title="Estudio de posts sociales">
				<Stack alignItems="center" sx={{ py: 6 }}>
					<CircularProgress />
				</Stack>
			</MainCard>
		);
	}

	return (
		<MainCard
			title="Estudio de posts sociales"
			secondary={
				<Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
					{health && !health.claude && <Chip size="small" color="error" variant="outlined" label="Claude sin API key" />}
					{health && !health.renderer && <Chip size="small" color="error" variant="outlined" label="Renderer offline" />}
					{health && health.claude && health.renderer && <Chip size="small" color="success" variant="outlined" label="Servicio OK" />}
				</Stack>
			}
		>
			<Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
				<Tab label="Estudio" />
				<Tab label="Guardados" />
			</Tabs>

			{tab === 0 && (
				<Grid container spacing={2}>
					{/* ---------- Panel izquierdo: diseño, contenido y publicación ---------- */}
					<Grid item xs={12} md={6}>
						<Stack spacing={2}>
							<MainCard title="Diseño" contentSX={{ p: 2 }}>
								<Stack spacing={1.5}>
									<Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
										<FormControl fullWidth size="small">
											<InputLabel>Plantilla</InputLabel>
											<Select value={templateId} label="Plantilla" onChange={(e) => setTemplateId(e.target.value as TemplateId)}>
												{templates.map((t) => (
													<MenuItem key={t.id} value={t.id}>
														{t.label}
													</MenuItem>
												))}
											</Select>
										</FormControl>
										<FormControl fullWidth size="small">
											<InputLabel>Formato</InputLabel>
											<Select value={formato} label="Formato" onChange={(e) => setFormato(e.target.value as FormatoId)}>
												{formats.map((f) => (
													<MenuItem key={f.id} value={f.id}>
														{f.label} · {f.width}×{f.height}
													</MenuItem>
												))}
											</Select>
										</FormControl>
									</Stack>

									<Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
										<FormControl fullWidth size="small">
											<InputLabel>Estilo</InputLabel>
											<Select value={estilo} label="Estilo" onChange={(e) => setEstilo(e.target.value)}>
												<MenuItem value="">
													<em>El de la plantilla{tplActual?.estiloPorDefecto ? ` (${tplActual.estiloPorDefecto})` : ""}</em>
												</MenuItem>
												{estilos.map((es) => (
													<MenuItem key={es.id} value={es.id}>
														{es.label} — {es.oscuro ? "oscuro" : "claro"}
													</MenuItem>
												))}
											</Select>
										</FormControl>

										<FormControl fullWidth size="small">
											<InputLabel>Composición</InputLabel>
											<Select value={composicion} label="Composición" onChange={(e) => setComposicion(e.target.value)}>
												<MenuItem value="">
													<em>La de la plantilla{tplActual?.composicionPorDefecto ? ` (${tplActual.composicionPorDefecto})` : ""}</em>
												</MenuItem>
												{composiciones.map((cm) => (
													<MenuItem key={cm.id} value={cm.id}>
														{cm.label}
													</MenuItem>
												))}
											</Select>
										</FormControl>

										<FormControl fullWidth size="small">
											<InputLabel>Pie</InputLabel>
											<Select value={pie} label="Pie" onChange={(e) => setPie(e.target.value)}>
												<MenuItem value="">
													<em>Con el contenido (por defecto)</em>
												</MenuItem>
												{pies.map((p) => (
													<MenuItem key={p.id} value={p.id}>
														{p.label}
													</MenuItem>
												))}
											</Select>
										</FormControl>
									</Stack>
									{pie && pies.find((p) => p.id === pie) && (
										<Typography variant="caption" color="text.secondary">
											{pies.find((p) => p.id === pie)?.description}
										</Typography>
									)}

									{tplActual && (
										<Typography variant="caption" color="text.secondary">
											{tplActual.description}
										</Typography>
									)}
									{estilo && estilos.find((es) => es.id === estilo) && (
										<Typography variant="caption" color="text.secondary">
											{estilos.find((es) => es.id === estilo)?.description}
										</Typography>
									)}
								</Stack>
							</MainCard>

							<MainCard title="Contenido" contentSX={{ p: 2 }}>
								<Stack spacing={1.5}>
									<TextField
										label="Prompt"
										placeholder="Ej: anunciá que ya cubrimos Catamarca, con tono sobrio"
										fullWidth
										multiline
										minRows={2}
										value={prompt}
										onChange={(e) => setPrompt(e.target.value)}
										helperText={
											health?.claude
												? "Lo que Claude usa para llenar los campos de abajo"
												: "Claude sin API key: completá los campos a mano"
										}
									/>
									<Stack direction="row" spacing={1} justifyContent="flex-end" flexWrap="wrap" useFlexGap>
										<Button size="small" variant="text" color="secondary" onClick={handleNuevo} sx={{ whiteSpace: "nowrap" }}>
											Limpiar
										</Button>
										{health?.claude && (
											<Button
												size="small"
												variant="outlined"
												startIcon={generando ? <CircularProgress size={14} color="inherit" /> : <Magicpen size={16} />}
												disabled={generando}
												onClick={handleGenerar}
												sx={{ whiteSpace: "nowrap" }}
											>
												{generando ? "Generando…" : "Generar con Claude"}
											</Button>
										)}
									</Stack>

									{warnings.length > 0 && (
										<Alert severity="warning" onClose={() => setWarnings([])}>
											<Typography variant="subtitle2">Revisá estos campos</Typography>
											{warnings.map((w, i) => (
												<Typography key={i} variant="caption" display="block">
													• {w}
												</Typography>
											))}
										</Alert>
									)}

									<Stack spacing={1.5}>{tplActual && <CamposPlantilla tpl={tplActual} contenido={contenido} setCampo={setCampo} />}</Stack>
								</Stack>
							</MainCard>

							<MainCard
								title="Publicación"
								contentSX={{ p: 2 }}
								secondary={
									editandoId && estadoPost ? (
										<Chip size="small" label={estadoPost} color={ESTADO_COLOR[estadoPost] || "default"} variant="outlined" />
									) : (
										<Chip size="small" label="sin guardar" variant="outlined" />
									)
								}
							>
								<Stack spacing={1.5}>
									<Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
										<TextField
											label="Título interno"
											size="small"
											fullWidth
											value={titulo}
											onChange={(e) => setTitulo(e.target.value)}
											helperText="Solo para identificarlo en la lista"
										/>
										{editandoId && estadoPost && (
											<FormControl size="small" sx={{ minWidth: 170 }}>
												<InputLabel>Estado</InputLabel>
												<Select
													value={estadoPost}
													label="Estado"
													disabled={cambiandoEstado || estadoPost === "programado"}
													onChange={(e) => handleCambiarEstado(e.target.value as EstadoPost)}
												>
													<MenuItem value="borrador">Borrador</MenuItem>
													<MenuItem value="aprobado">Aprobado</MenuItem>
													{estadoPost === "programado" && <MenuItem value="programado">Programado</MenuItem>}
													<MenuItem value="publicado">Publicado</MenuItem>
												</Select>
											</FormControl>
										)}
									</Stack>
									{editandoId && estadoPost && estadoPost !== "publicado" && estadoPost !== "programado" && (
										<Box>
											<Button
												size="small"
												variant="outlined"
												color="success"
												startIcon={cambiandoEstado ? <CircularProgress size={14} color="inherit" /> : <TickCircle size={16} />}
												disabled={cambiandoEstado}
												onClick={() => handleCambiarEstado("publicado")}
											>
												Marcar como publicado
											</Button>
											<Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
												Para posts subidos a mano. Si publicás desde acá con Meta, el estado se marca solo.
											</Typography>
										</Box>
									)}
									<TextField
										label="Caption del post"
										size="small"
										fullWidth
										multiline
										minRows={3}
										value={caption}
										onChange={(e) => setCaption(e.target.value)}
										helperText={`${caption.length}/2200 — el texto que acompaña a la imagen`}
										InputProps={{
											endAdornment: (
												<InputAdornment position="end" sx={{ alignSelf: "flex-start", mt: 0.5 }}>
													<Tooltip title="Copiar caption">
														<span>
															<IconButton
																aria-label="Copiar caption"
																size="small"
																edge="end"
																disabled={!caption.trim()}
																onClick={() => copiarCaption(caption)}
															>
																<Copy size={16} />
															</IconButton>
														</span>
													</Tooltip>
												</InputAdornment>
											),
										}}
									/>
									<Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
										<Button
											variant="text"
											size="small"
											startIcon={generandoCaption ? <CircularProgress size={14} color="inherit" /> : <Magicpen size={16} />}
											disabled={generandoCaption}
											onClick={handleCaptionIA}
										>
											{generandoCaption ? "Generando…" : "Generar caption con IA"}
										</Button>
										<Button
											variant="text"
											size="small"
											startIcon={<ClipboardText size={16} />}
											disabled={!caption.trim()}
											onClick={() => copiarCaption(caption)}
										>
											Copiar caption
										</Button>
									</Stack>

									{/* Programar / publicar en Facebook e Instagram vía Graph API.
							    Solo para posts guardados: la imagen que se sube es la
							    archivada en S3, no la del preview. `key` fuerza un panel
							    nuevo al cambiar de post. */}
									{editandoId && <MetaPublicarPanel key={editandoId} postId={editandoId} onChange={() => cargarPosts()} />}
								</Stack>
							</MainCard>
						</Stack>
					</Grid>

					{/* ---------- Panel derecho: piezas (render, guardado, preview) y video ---------- */}
					<Grid item xs={12} md={6}>
						<Stack spacing={2}>
							<MainCard title="Piezas" contentSX={{ p: 2 }}>
								<Stack spacing={1.5}>
									<Grid container spacing={1}>
										<Grid item xs={6}>
											<Button
												variant="outlined"
												fullWidth
												startIcon={renderizando ? <CircularProgress size={16} color="inherit" /> : <Refresh size={18} />}
												disabled={renderizando || excesos.length > 0 || !health?.renderer}
												onClick={handleRenderizar}
												sx={{ whiteSpace: "nowrap" }}
											>
												{renderizando ? "Renderizando…" : "Renderizar"}
											</Button>
										</Grid>
										<Grid item xs={6}>
											<Button
												variant="outlined"
												fullWidth
												startIcon={generandoVariantes ? <CircularProgress size={16} color="inherit" /> : <Gallery size={18} />}
												disabled={generandoVariantes || excesos.length > 0 || !health?.renderer}
												onClick={handleVariantes}
												sx={{ whiteSpace: "nowrap" }}
											>
												{generandoVariantes ? "Generando…" : "Los 4 formatos"}
											</Button>
										</Grid>
										<Grid item xs={12}>
											<Button
												variant="contained"
												fullWidth
												startIcon={guardando || guardandoPiezas ? <CircularProgress size={16} color="inherit" /> : <TickCircle size={18} />}
												disabled={guardando || guardandoPiezas}
												onClick={handleGuardar}
												sx={{ whiteSpace: "nowrap" }}
											>
												{guardando || guardandoPiezas
													? "Guardando…"
													: editandoId
													? "Actualizar post y archivar piezas"
													: "Guardar post y archivar piezas"}
											</Button>
										</Grid>
									</Grid>
									{/* Guardar hace dos cosas y no era evidente: persiste el contenido y
							    sube a S3 lo que esté renderizado en pantalla. */}
									<Typography variant="caption" color="text.secondary" sx={{ mt: -1 }}>
										{images.length > 0 || variantes.some((v) => v.formato === formato && (v.images || []).length > 0) || video
											? (() => {
													const conImg = variantes.filter((v) => (v.images || []).length > 0);
													const n = conImg.length > 0 ? conImg.reduce((a, v) => a + (v.images || []).length, 0) : images.length;
													const fmts = conImg.length > 0 ? ` en ${conImg.length} formato${conImg.length > 1 ? "s" : ""}` : "";
													return `Al guardar también quedan archivadas las piezas de esta pantalla${
														n > 0 ? `: ${n} imagen${n > 1 ? "es" : ""}${fmts}` : ""
													}${n > 0 && video ? " y" : video ? ": " : ""}${video ? " el video" : ""}.`;
											  })()
											: "Guarda el contenido del post. Si además renderizás, las piezas quedan archivadas junto con él."}
									</Typography>

									{generandoVariantes && progresoRender?.variantes?.activo && (
										<Typography variant="caption" color="text.secondary" sx={{ mt: -1 }}>
											Formato {progresoRender.variantes.indice} de {progresoRender.variantes.total}
											{progresoRender.variantes.formato
												? ` · ${formats.find((f) => f.id === progresoRender.variantes?.formato)?.label || progresoRender.variantes.formato}`
												: ""}
											{progresoRender.variantes.segundos ? ` · ${progresoRender.variantes.segundos}s` : ""}
										</Typography>
									)}
								</Stack>
							</MainCard>

							{/* Video: story 1080x1920, que es el formato en que IG publica video.
							    Cerrado por defecto: es la minoría de los posts. */}
							<Accordion
								disableGutters
								defaultExpanded={Boolean(video)}
								sx={{ "&:before": { display: "none" }, borderRadius: 1, boxShadow: 1 }}
							>
								<AccordionSummary expandIcon={<ArrowDown2 size={16} />}>
									<Stack direction="row" alignItems="center" spacing={1}>
										<VideoPlay size={18} />
										<Typography variant="subtitle2">Video 1080×1920</Typography>
										<Typography variant="caption" color="text.secondary">
											reel o story · opcional
										</Typography>
									</Stack>
								</AccordionSummary>
								<AccordionDetails sx={{ pt: 0 }}>
									<Stack spacing={1.5}>
										<FormControl fullWidth size="small">
											<InputLabel>Destino</InputLabel>
											<Select value={formatoVideo} label="Destino" onChange={(e) => setFormatoVideo(e.target.value as FormatoId)}>
												<MenuItem value="reel">Reel — hasta 90s</MenuItem>
												<MenuItem value="story">Story — se corta cada 15s</MenuItem>
												<MenuItem value="horizontal">Horizontal 16:9 — YouTube / Google Ads</MenuItem>
											</Select>
										</FormControl>
										{formatoVideo === "horizontal" && (
											<Typography variant="caption" color="text.secondary">
												Para descargar y subir a Google Ads. Si lo guardás en el post reemplaza al reel, y el reel no se puede publicar
												hasta volver a generarlo.
											</Typography>
										)}
										<FormControl fullWidth size="small">
											<InputLabel>Animación</InputLabel>
											<Select value={animacion} label="Animación" onChange={(e) => setAnimacion(e.target.value)}>
												{animsDisponibles.map((a) => (
													<MenuItem key={a.id} value={a.id}>
														{a.label}
														{a.duracion ? ` · ${a.duracion}s` : ""}
													</MenuItem>
												))}
											</Select>
										</FormControl>
										{animsDisponibles.find((a) => a.id === animacion) && (
											<Typography variant="caption" color="text.secondary">
												{animsDisponibles.find((a) => a.id === animacion)?.description}
											</Typography>
										)}
										<FormControl fullWidth size="small">
											<InputLabel>Duración</InputLabel>
											<Select value={duracionVideo} label="Duración" onChange={(e) => setDuracionVideo(e.target.value)}>
												<MenuItem value="">Automática — según el contenido</MenuItem>
												<MenuItem value="20">20 s</MenuItem>
												<MenuItem value="30">30 s</MenuItem>
												<MenuItem value="45">45 s</MenuItem>
												<MenuItem value="60">60 s — tope de una story</MenuItem>
												<MenuItem value="90">90 s — solo reel</MenuItem>
											</Select>
										</FormControl>
										{Number(duracionVideo) > 60 && (
											<Typography variant="caption" color="warning.main">
												Más de 60 s: Instagram lo acepta como reel; una story se corta en tramos.
											</Typography>
										)}
										{clips.length > 0 && (
											<Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
												<FormControl fullWidth size="small">
													<InputLabel>Intro</InputLabel>
													<Select value={introClip} label="Intro" onChange={(e) => setIntroClip(e.target.value)}>
														<MenuItem value="">Sin intro</MenuItem>
														{clips.map((c) => (
															<MenuItem key={c.id} value={c.id}>
																{c.label} · {formatNumber(c.duracionMs / 1000, 1)}s
															</MenuItem>
														))}
													</Select>
												</FormControl>
												<FormControl fullWidth size="small">
													<InputLabel>Cierre</InputLabel>
													<Select value={cierreClip} label="Cierre" onChange={(e) => setCierreClip(e.target.value)}>
														<MenuItem value="">Sin cierre</MenuItem>
														{clips.map((c) => (
															<MenuItem key={c.id} value={c.id}>
																{c.label} · {formatNumber(c.duracionMs / 1000, 1)}s
															</MenuItem>
														))}
													</Select>
												</FormControl>
											</Stack>
										)}
										{cierreClip === "logo-cta" && (
											<TextField
												size="small"
												fullWidth
												label="Frase de cierre"
												placeholder="Probala gratis"
												value={cierreTexto}
												onChange={(e) => setCierreTexto(e.target.value.slice(0, 28))}
												inputProps={{ maxLength: 28, "data-testid": "social-cierre-texto" }}
												helperText={`${cierreTexto.length}/28 · vacía, el cierre dice «Probala gratis». Se guarda con el post.`}
											/>
										)}
										{(introClip || cierreClip) && (
											<Typography variant="caption" color="text.secondary">
												El logo animado de la app abre y/o cierra el video. Su duración sale del tope de 90s: el post cede ese tiempo.
											</Typography>
										)}
										{audios.length > 0 && (
											<FormControl fullWidth size="small">
												<InputLabel>Música</InputLabel>
												<Select value={audioPista} label="Música" onChange={(e) => setAudioPista(e.target.value)}>
													<MenuItem value="">Sin música</MenuItem>
													{audios.map((a) => (
														<MenuItem key={a.id} value={a.id}>
															{a.label}
														</MenuItem>
													))}
												</Select>
											</FormControl>
										)}
										<Button
											variant="contained"
											fullWidth
											startIcon={generandoVideo ? <CircularProgress size={16} color="inherit" /> : <VideoPlay size={18} />}
											disabled={videoEnCurso || excesos.length > 0 || !health?.renderer}
											onClick={handleVideo}
										>
											{generandoVideo ? "Renderizando video…" : "Generar video"}
										</Button>
										{generandoVideo && (
											<Typography variant="caption" color="text.secondary">
												{progresoRender?.activo
													? progresoRender.encodeando
														? `Capturados ${progresoRender.total} frames — armando el video…`
														: `Capturando ${progresoRender.frames} de ${progresoRender.total} frames (${progresoRender.porcentaje}%) · ${progresoRender.segundos}s`
													: "El render captura un frame por vez: un video de 30 s tarda ~2 minutos y uno de 90 s, ~3."}
											</Typography>
										)}
										{video && (
											<Box>
												<Box
													component="video"
													src={`data:video/mp4;base64,${video.video}`}
													controls
													autoPlay
													loop
													muted
													playsInline
													sx={{ width: "100%", display: "block", borderRadius: 1, boxShadow: 3, bgcolor: "#000" }}
												/>
												<Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mt: 0.5 }}>
													<Typography variant="caption" color="text.secondary">
														{video.width}×{video.height} · {formatNumber(video.duracionMs / 1000, 1)}s · {formatBytes(video.bytes, 0)}
													</Typography>
													<Button
														size="small"
														startIcon={<DocumentDownload size={16} />}
														onClick={() => downloadVideo(video.video, `${templateId}-${video.animacion}`)}
													>
														Descargar mp4
													</Button>
												</Stack>
											</Box>
										)}
									</Stack>
								</AccordionDetails>
							</Accordion>

							{excesos.length > 0 && (
								<Alert severity="error">
									<Typography variant="subtitle2">Hay campos que exceden el límite</Typography>
									{excesos.map((e, i) => (
										<Typography key={i} variant="caption" display="block">
											• {e}
										</Typography>
									))}
								</Alert>
							)}

							{variantes.length > 0 && (
								<MainCard content={false} sx={{ p: 2 }}>
									<Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
										<Typography variant="subtitle2">Variantes por formato</Typography>
										<Button size="small" startIcon={<DocumentDownload size={16} />} onClick={handleDescargarTodo}>
											Descargar todo
										</Button>
									</Stack>
									<Grid container spacing={1.5}>
										{variantes.map((v) => (
											<Grid item xs={6} key={v.formato}>
												{v.error ? (
													<Alert severity="error">
														<Typography variant="caption">
															{v.label}: {v.error}
														</Typography>
													</Alert>
												) : (
													<Box>
														<Box
															component="img"
															src={`data:image/png;base64,${(v.images || [])[0]}`}
															alt={v.label}
															sx={{ width: "100%", display: "block", borderRadius: 1, boxShadow: 2 }}
														/>
														<Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mt: 0.5 }}>
															<Typography variant="caption" color="text.secondary">
																{v.label} · {v.width}×{v.height}
																{(v.images || []).length > 1 ? ` · ${(v.images || []).length} slides` : ""}
															</Typography>
															<Tooltip title="Descargar">
																<IconButton
																	size="small"
																	onClick={() =>
																		(v.images || []).forEach((img, i) =>
																			downloadImage(img, `${templateId}-${v.formato}${(v.images || []).length > 1 ? `-${i + 1}` : ""}`),
																		)
																	}
																>
																	<DocumentDownload size={16} />
																</IconButton>
															</Tooltip>
														</Stack>
													</Box>
												)}
											</Grid>
										))}
									</Grid>
								</MainCard>
							)}

							{images.length === 0 ? (
								<MainCard content={false} sx={{ p: 4, textAlign: "center", bgcolor: "background.default" }}>
									<Typography variant="body2" color="text.secondary">
										Renderizá para ver el resultado
									</Typography>
									{fmtActual && (
										<Typography variant="caption" color="text.secondary">
											{fmtActual.width}×{fmtActual.height} px
										</Typography>
									)}
								</MainCard>
							) : (
								<Stack spacing={2}>
									{images.map((img, i) => (
										<Box key={i}>
											<Box
												component="img"
												src={`data:image/png;base64,${img}`}
												alt={`Slide ${i + 1}`}
												sx={{ width: "100%", display: "block", borderRadius: 1, boxShadow: 3 }}
											/>
											<Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mt: 0.5 }}>
												<Typography variant="caption" color="text.secondary">
													{images.length > 1 ? `Slide ${i + 1} de ${images.length}` : "Imagen"} ·{" "}
													{fmtActual ? `${fmtActual.width}×${fmtActual.height}` : ""}
												</Typography>
												<Tooltip title="Descargar PNG">
													<IconButton
														size="small"
														onClick={() => downloadImage(img, `${templateId}-${formato}${images.length > 1 ? `-${i + 1}` : ""}`)}
													>
														<DocumentDownload size={18} />
													</IconButton>
												</Tooltip>
											</Stack>
										</Box>
									))}
								</Stack>
							)}
						</Stack>
					</Grid>
				</Grid>
			)}

			{tab === 1 && (
				<Box>
					<Stack direction="row" alignItems="center" spacing={1.5} flexWrap="wrap" useFlexGap sx={{ mb: 1.5 }}>
						<FormControl size="small" sx={{ minWidth: 220 }}>
							<InputLabel>Plantilla</InputLabel>
							<Select
								value={filtroPlantilla}
								label="Plantilla"
								onChange={(e) => {
									setFiltroPlantilla(e.target.value as TemplateId | "");
									setPostsPage(0);
								}}
							>
								<MenuItem value="">Todas las plantillas</MenuItem>
								{templates.map((t) => (
									<MenuItem key={t.id} value={t.id}>
										{t.label}
									</MenuItem>
								))}
							</Select>
						</FormControl>
						<FormControl size="small" sx={{ minWidth: 150 }}>
							<InputLabel>Estado</InputLabel>
							<Select
								value={filtroEstado}
								label="Estado"
								onChange={(e) => {
									setFiltroEstado(e.target.value as EstadoPost | "");
									setPostsPage(0);
								}}
							>
								<MenuItem value="">Todos</MenuItem>
								<MenuItem value="borrador">Borrador</MenuItem>
								<MenuItem value="aprobado">Aprobado</MenuItem>
								<MenuItem value="programado">Programado</MenuItem>
								<MenuItem value="publicado">Publicado</MenuItem>
							</Select>
						</FormControl>
						<FormControlLabel
							control={<Checkbox size="small" checked={soloPromocionados} onChange={(e) => setSoloPromocionados(e.target.checked)} />}
							label="Solo promocionados"
						/>
						<FormControl size="small" sx={{ minWidth: 160 }}>
							<InputLabel>Orden</InputLabel>
							<Select
								value={ordenPosts}
								label="Orden"
								onChange={(e) => {
									setOrdenPosts(e.target.value as OrdenPosts);
									setPostsPage(0);
								}}
							>
								<MenuItem value="recientes">Más recientes</MenuItem>
								<MenuItem value="antiguos">Más antiguos</MenuItem>
							</Select>
						</FormControl>
						<Box sx={{ flex: 1, display: { xs: "none", sm: "block" } }} />
						<Button size="small" startIcon={<Refresh size={16} />} onClick={cargarPosts} disabled={loadingPosts}>
							Actualizar
						</Button>
					</Stack>
					<TableContainer>
						<Table size="small">
							<TableHead>
								<TableRow>
									{/* Miniatura de la pieza ya generada y guardada en S3 */}
									<TableCell sx={{ width: 72 }} />
									<TableCell>Título</TableCell>
									{/* En mobile sobreviven miniatura, título, estado y acciones: lo que
									    identifica un post y lo que se hace con él. Plantilla, formato,
									    animación y fecha son metadata que ahí sólo aporta scroll. */}
									<TableCell sx={{ display: { xs: "none", md: "table-cell" } }}>Plantilla</TableCell>
									<TableCell sx={{ display: { xs: "none", md: "table-cell" } }}>Formato</TableCell>
									<TableCell sx={{ display: { xs: "none", md: "table-cell" } }}>Animación</TableCell>
									<TableCell>Estado</TableCell>
									<TableCell sx={{ display: { xs: "none", md: "table-cell" } }}>Creado</TableCell>
									<TableCell align="right">Acciones</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{loadingPosts && (
									<TableRow>
										<TableCell colSpan={8} align="center" sx={{ py: 4 }}>
											<CircularProgress size={24} />
										</TableCell>
									</TableRow>
								)}
								{!loadingPosts && posts.length === 0 && (
									<TableRow>
										<TableCell colSpan={8} align="center" sx={{ py: 4 }}>
											{hayFiltros ? (
												<Stack spacing={1} alignItems="center">
													<Typography variant="body2" color="text.secondary">
														Ningún post guardado coincide con estos filtros
													</Typography>
													<Button size="small" onClick={limpiarFiltros}>
														Limpiar filtros
													</Button>
												</Stack>
											) : (
												<Typography variant="body2" color="text.secondary">
													Todavía no hay posts guardados
												</Typography>
											)}
										</TableCell>
									</TableRow>
								)}
								{!loadingPosts &&
									posts
										.filter((p) => !soloPromocionados || Boolean(p.promocion?.campaignId))
										.map((p) => (
											<TableRow key={p._id} hover>
												<TableCell sx={{ width: 72, pr: 0 }}>
													{p.mediaResumen?.previewUrl ? (
														<Tooltip
															title={`Ver lo guardado: ${p.mediaResumen.imagenes} imagen(es)${
																p.mediaResumen.formatos?.length
																	? ` en ${p.mediaResumen.formatos.length} formato${p.mediaResumen.formatos.length > 1 ? "s" : ""}`
																	: ""
															}${p.mediaResumen.video ? " + video" : ""}`}
														>
															<Box
																component="img"
																src={p.mediaResumen.previewUrl}
																alt=""
																{...clickableProps(() => handleVerPiezas(p))}
																sx={{
																	width: 48,
																	height: 64,
																	objectFit: "cover",
																	borderRadius: 1,
																	border: "1px solid",
																	borderColor: "divider",
																	display: "block",
																	cursor: "pointer",
																	transition: "border-color 0.2s ease, transform 0.2s ease",
																	"&:hover": { borderColor: "primary.main", transform: "scale(1.06)" },
																}}
															/>
														</Tooltip>
													) : p.mediaResumen?.video ? (
														<Tooltip title="Ver el video guardado">
															<Box
																{...clickableProps(() => handleVerPiezas(p))}
																sx={{
																	cursor: "pointer",
																	width: 48,
																	height: 64,
																	borderRadius: 1,
																	border: "1px solid",
																	borderColor: "divider",
																	display: "flex",
																	alignItems: "center",
																	justifyContent: "center",
																	color: "text.secondary",
																}}
															>
																<VideoPlay size={20} />
															</Box>
														</Tooltip>
													) : (
														<Box
															sx={{
																width: 48,
																height: 64,
																borderRadius: 1,
																border: "1px dashed",
																borderColor: "divider",
															}}
														/>
													)}
												</TableCell>
												<TableCell>{p.titulo}</TableCell>
												<TableCell sx={{ display: { xs: "none", md: "table-cell" } }}>
													{templates.find((t) => t.id === p.templateId)?.label || p.templateId}
												</TableCell>
												<TableCell sx={{ display: { xs: "none", md: "table-cell" } }}>
													{formats.find((f) => f.id === p.formato)?.label || p.formato}
												</TableCell>
												<TableCell sx={{ display: { xs: "none", md: "table-cell" } }}>
													<Typography variant="caption" color="text.secondary">
														{animacionEfectiva(p)}
													</Typography>
												</TableCell>
												<TableCell>
													<Chip size="small" label={p.estado} color={ESTADO_COLOR[p.estado] || "default"} variant="outlined" />
													<RedesMeta post={p} />
													{p.publicadoEn && (
														<Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
															{fmtDate(p.publicadoEn)}
														</Typography>
													)}
												</TableCell>
												<TableCell sx={{ display: { xs: "none", md: "table-cell" } }}>{fmtDate(p.createdAt)}</TableCell>
												<TableCell align="right">
													<Button size="small" onClick={() => handleAbrirPost(p)}>
														Abrir
													</Button>
													<Tooltip
														title={
															p.estado === "programado"
																? "Programado en Meta — cancelá la programación desde el editor"
																: p.estado === "publicado"
																? "Publicado — volver a borrador"
																: "Marcar como publicado"
														}
													>
														<span>
															<IconButton
																aria-label={p.estado === "publicado" ? "Volver a borrador" : "Marcar como publicado"}
																size="small"
																color={p.estado === "publicado" ? "success" : "default"}
																disabled={p.estado === "programado"}
																onClick={() => handleTogglePublicado(p)}
															>
																<TickCircle size={16} variant={p.estado === "publicado" ? "Bold" : "Linear"} />
															</IconButton>
														</span>
													</Tooltip>
													<Tooltip title={p.caption ? "Copiar caption al portapapeles" : "Este post no tiene caption"}>
														<span>
															<IconButton
																aria-label="Copiar caption"
																size="small"
																disabled={!p.caption}
																onClick={() => copiarCaption(p.caption)}
															>
																<ClipboardText size={16} />
															</IconButton>
														</span>
													</Tooltip>
													<Tooltip title={videoEnCurso ? "Hay un video generándose" : "Generar video con la animación guardada"}>
														{/* El span hace falta para que el tooltip siga apareciendo
													    con el botón deshabilitado. */}
														<span>
															<IconButton size="small" disabled={videoEnCurso} onClick={() => handleVideoDePost(p)}>
																<VideoPlay size={16} />
															</IconButton>
														</span>
													</Tooltip>
													<Tooltip title="Duplicar cambiando solo los datos">
														<IconButton size="small" onClick={() => handleAbrirDuplicar(p)}>
															<Copy size={16} />
														</IconButton>
													</Tooltip>
													<IconButton aria-label="Eliminar publicación" size="small" color="error" onClick={() => setABorrar(p)}>
														<Trash size={16} />
													</IconButton>
												</TableCell>
											</TableRow>
										))}
							</TableBody>
						</Table>
					</TableContainer>
					<TablePagination
						component="div"
						count={postsTotal}
						page={postsPage}
						onPageChange={(_, p) => setPostsPage(p)}
						rowsPerPage={postsRowsPerPage}
						onRowsPerPageChange={(e) => {
							setPostsRowsPerPage(parseInt(e.target.value, 10));
							setPostsPage(0);
						}}
						rowsPerPageOptions={[10, 25, 50, 100]}
					/>
				</Box>
			)}

			{/* Video de un post guardado: usa la animación grabada en el post */}
			<Dialog open={Boolean(videoPost)} onClose={() => setVideoPost(null)} maxWidth="xs" fullWidth>
				<DialogTitle>{videoPost?.post.titulo}</DialogTitle>
				<DialogContent dividers>
					{generandoVideoPost && (
						<Stack alignItems="center" spacing={1.5} sx={{ py: 4 }}>
							<CircularProgress />
							<Typography variant="caption" color="text.secondary">
								Renderizando con la animación «{videoPost ? animacionEfectiva(videoPost.post) : ""}».{" "}
								{progresoRender?.activo
									? progresoRender.encodeando
										? "Armando el video…"
										: `${progresoRender.porcentaje}% — ${progresoRender.frames}/${progresoRender.total} frames.`
									: "Un video de 30 s tarda ~2 minutos."}
							</Typography>
						</Stack>
					)}
					{videoPost?.video && (
						<Box>
							<Box
								component="video"
								src={`data:video/mp4;base64,${videoPost.video.video}`}
								controls
								autoPlay
								loop
								muted
								playsInline
								sx={{ width: "100%", display: "block", borderRadius: 1, bgcolor: "#000" }}
							/>
							<Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: "block" }}>
								{videoPost.video.width}×{videoPost.video.height} · {formatNumber(videoPost.video.duracionMs / 1000, 1)}s ·{" "}
								{formatBytes(videoPost.video.bytes, 0)} · animación: {videoPost.video.animacion}
							</Typography>
						</Box>
					)}
				</DialogContent>
				<DialogActions>
					{videoPost?.video && (
						<Button
							variant="contained"
							disabled={guardandoPiezas}
							onClick={async () => {
								if (!videoPost?.video) return;
								const r = await persistirPiezas(videoPost.post._id, false, {
									video: videoPost.video.video,
									formato: videoPost.post.formato,
									duracionMs: videoPost.video.duracionMs,
									portadaMs: videoPost.video.portadaMs,
								});
								if (r === "ok") {
									setVideoPost(null);
									cargarPosts();
								}
							}}
						>
							{guardandoPiezas ? "Guardando…" : "Guardar en el post"}
						</Button>
					)}
					<Box sx={{ flex: 1 }} />
					<Button onClick={() => setVideoPost(null)}>Cerrar</Button>
					{videoPost?.video && (
						<Button
							variant="contained"
							startIcon={<DocumentDownload size={16} />}
							onClick={() => downloadVideo(videoPost.video!.video, `${videoPost.post.templateId}-${videoPost.video!.animacion}`)}
						>
							Descargar mp4
						</Button>
					)}
				</DialogActions>
			</Dialog>

			{/* Duplicar: para series recurrentes, editar los datos sin pasar por el LLM */}
			<Dialog open={Boolean(aDuplicar)} onClose={() => setADuplicar(null)} maxWidth="sm" fullWidth>
				<DialogTitle>Duplicar post</DialogTitle>
				<DialogContent dividers>
					<Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
						Se crea un post nuevo con la misma plantilla y el mismo caption. Cambiá solo los datos que corresponda; lo que dejes igual se
						hereda del original.
					</Typography>
					<Stack spacing={1.5}>
						<TextField label="Título interno" size="small" fullWidth value={tituloDup} onChange={(e) => setTituloDup(e.target.value)} />
						<Divider>
							<Typography variant="caption" color="text.secondary">
								Contenido
							</Typography>
						</Divider>
						{aDuplicar &&
							(() => {
								const tpl = templates.find((t) => t.id === aDuplicar.templateId);
								if (!tpl) return null;
								return (
									<CamposPlantilla
										tpl={tpl}
										contenido={contenidoDup}
										setCampo={(field, value) => setContenidoDup((prev) => ({ ...prev, [field]: value }))}
									/>
								);
							})()}
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setADuplicar(null)}>Cancelar</Button>
					<Button variant="contained" onClick={handleDuplicar} disabled={duplicando}>
						{duplicando ? "Duplicando…" : "Crear duplicado"}
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={Boolean(aBorrar)} onClose={() => setABorrar(null)}>
				<DialogTitle>Eliminar post</DialogTitle>
				<DialogContent>
					<Typography variant="body2">
						¿Eliminar «{aBorrar?.titulo}»? Se borra el contenido guardado; esta acción no se puede deshacer.
					</Typography>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setABorrar(null)}>Cancelar</Button>
					<Button color="error" variant="contained" onClick={handleBorrar}>
						Eliminar
					</Button>
				</DialogActions>
			</Dialog>
			{/* Visor de piezas guardadas: se abre desde la miniatura de la tabla. Las
			    URLs son prefirmadas y vencen a los 15 min, por eso se piden al abrir. */}
			<Dialog open={Boolean(piezasDe)} onClose={() => setPiezasDe(null)} maxWidth="md" fullWidth>
				<DialogTitle>Piezas guardadas — {piezasDe?.titulo}</DialogTitle>
				<DialogContent dividers>
					{cargandoPiezas && (
						<Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
							<CircularProgress size={28} />
						</Box>
					)}
					{!cargandoPiezas && piezas && (
						<Stack spacing={2}>
							{piezas.actualizadoEn && (
								<Typography variant="caption" color="text.secondary">
									Guardadas el {fmtDate(piezas.actualizadoEn)}
								</Typography>
							)}
							{/* Agrupadas por formato: un post puede tener el mismo carrusel
							    archivado en feed, square y story. */}
							{piezas.imagenes.length > 0 &&
								Object.entries(
									piezas.imagenes.reduce<Record<string, typeof piezas.imagenes>>((acc, img) => {
										const f = img.formato || "sin formato";
										(acc[f] = acc[f] || []).push(img);
										return acc;
									}, {}),
								).map(([fmt, imgs]) => (
									<Box key={fmt}>
										<Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
											<Typography variant="subtitle2">{formats.find((f) => f.id === fmt)?.label || fmt}</Typography>
											{(() => {
												const info = formats.find((f) => f.id === fmt);
												const pesoKb = imgs.reduce((a, x) => a + (x.bytes || 0), 0) / 1024;
												return (
													<Typography variant="caption" color="text.secondary">
														{info ? `${info.width}×${info.height} · ` : ""}
														{imgs.length} imagen{imgs.length > 1 ? "es" : ""} ·{" "}
														{formatBytes(pesoKb * 1024)}
													</Typography>
												);
											})()}
										</Stack>
										<Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 1.5 }}>
											{imgs.map((img, i) => (
												<Box key={img.key}>
													<Box
														component="a"
														href={img.url}
														target="_blank"
														rel="noopener"
														sx={{ display: "block", textDecoration: "none" }}
													>
														<Box
															component="img"
															src={img.url}
															alt={`Slide ${i + 1}`}
															sx={{
																width: "100%",
																borderRadius: 1,
																border: "1px solid",
																borderColor: "divider",
																display: "block",
															}}
														/>
													</Box>
													<Stack direction="row" spacing={0.5} alignItems="center" justifyContent="space-between">
														<Typography variant="caption" color="text.secondary">
															{imgs.length > 1 ? `Slide ${i + 1}` : "Imagen"}
															{img.bytes ? ` · ${Math.round(img.bytes / 1024)} KB` : ""}
														</Typography>
														<Tooltip title="Descargar PNG">
															<IconButton size="small" component="a" href={img.urlDescarga || img.url} download>
																<DocumentDownload size={14} />
															</IconButton>
														</Tooltip>
													</Stack>
												</Box>
											))}
										</Box>
									</Box>
								))}
							{piezas.video && (
								<Box>
									<Typography variant="subtitle2" sx={{ mb: 1 }}>
										Video {piezas.video.duracionMs ? `· ${formatNumber(piezas.video.duracionMs / 1000, 1)}s` : ""}{" "}
										{piezas.video.bytes ? `· ${formatBytes(piezas.video.bytes)}` : ""}
									</Typography>
									<Box
										component="video"
										src={piezas.video.url}
										controls
										sx={{ width: "100%", maxHeight: 420, borderRadius: 1, bgcolor: "black" }}
									/>
								</Box>
							)}
							{piezas.imagenes.length === 0 && !piezas.video && (
								<Typography variant="body2" color="text.secondary">
									Este post no tiene piezas guardadas.
								</Typography>
							)}
							<Typography variant="caption" color="text.secondary">
								Los enlaces vencen a los {Math.round((piezas.ttlSegundos || 900) / 60)} minutos: si el visor queda abierto mucho tiempo,
								volvé a abrirlo.
							</Typography>
						</Stack>
					)}
				</DialogContent>
				<DialogActions>
					<Button color="error" onClick={handleBorrarPiezas} disabled={cargandoPiezas || !piezas}>
						Eliminar guardadas
					</Button>
					<Box sx={{ flex: 1 }} />
					{piezas?.video && (
						<Button component="a" href={piezas.video.urlDescarga || piezas.video.url} download startIcon={<DocumentDownload size={16} />}>
							Descargar mp4
						</Button>
					)}
					<Button onClick={() => setPiezasDe(null)}>Cerrar</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={Boolean(confirmarReemplazo)} onClose={() => setConfirmarReemplazo(null)} maxWidth="xs" fullWidth>
				<DialogTitle>Reemplazar las piezas guardadas</DialogTitle>
				<DialogContent>
					<Typography variant="body2" sx={{ mb: 1 }}>
						Este post ya tiene {confirmarReemplazo?.existente.imagenes ? `${confirmarReemplazo.existente.imagenes} imagen(es)` : ""}
						{confirmarReemplazo?.existente.imagenes && confirmarReemplazo?.existente.video ? " y " : ""}
						{confirmarReemplazo?.existente.video ? "un video" : ""} guardadas
						{confirmarReemplazo?.existente.actualizadoEn
							? ` el ${new Date(confirmarReemplazo.existente.actualizadoEn).toLocaleString("es-AR")}`
							: ""}
						.
					</Typography>
					<Typography variant="body2" color="text.secondary">
						Si continuás, se suben las que están en pantalla y las anteriores se borran. Solo se reemplaza lo que estás guardando ahora: si
						no renderizaste el video, el video guardado queda como está.
					</Typography>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setConfirmarReemplazo(null)} disabled={guardandoPiezas}>
						Conservar las guardadas
					</Button>
					<Button
						variant="contained"
						disabled={guardandoPiezas}
						onClick={async () => {
							const pendiente = confirmarReemplazo;
							if (!pendiente) return;
							setConfirmarReemplazo(null);
							await persistirPiezas(pendiente.postId, true, pendiente.otras);
						}}
					>
						{guardandoPiezas ? "Guardando…" : "Reemplazar"}
					</Button>
				</DialogActions>
			</Dialog>
		</MainCard>
	);
};

export default SocialStudio;
