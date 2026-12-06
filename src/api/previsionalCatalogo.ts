import adminAxios from "utils/adminAxios";

/**
 * Catálogo del paso «Movilidad» del asistente del retroactivo previsional (admin-api /api/previsional-catalogo).
 * El motor del hub sabe calcular más índices de los que la pantalla ofrece: acá se decide cuáles se muestran, con qué
 * nombre, qué fallo los respalda y en qué período rigen. Las validaciones las hace el hub.
 */
export type TipoEntrada = "criterio" | "patron";
export type Origen = "fabrica" | "modificado" | "panel";

export interface Segmento {
	indice: string;
	/** "AAAA-MM"; null = desde el haber inicial. */
	desde: string | null;
	/** Solo en criterios por período. */
	hasta?: string;
	/** Tramo de acompañamiento: cede ante cualquier otro criterio. */
	relleno?: boolean;
	/** Porcentaje propio del tramo (p. ej. el aumento de marzo de 2018 que fija la sentencia). */
	porcentaje?: number;
}

interface EntradaBase {
	tipo: TipoEntrada;
	id: string;
	label: string;
	habilitado: boolean;
	orden: number;
	nota: string;
	origen: Origen;
	deFabrica: boolean;
}

export interface Criterio extends EntradaBase {
	tipo: "criterio";
	fallo: string;
	segmentos: Segmento[];
	requiere: string[];
}

export interface Patron extends EntradaBase {
	tipo: "patron";
	descripcion: string;
	tramos: Segmento[];
	generador: string | null;
	estricto: boolean;
	noInferiorAlPercibido: boolean;
	/** "bluecorp": fallo del catálogo de BlueCorp (haber reajustado); "asistente" o ausente: patrón del asistente. */
	grupo?: "asistente" | "bluecorp";
	tribunal?: string;
	falloId?: string | null;
}

export interface IndiceMotor {
	value: string;
	label: string;
	criterios: { id: string; habilitado: boolean }[];
	patrones: { id: string; habilitado: boolean }[];
	enPantalla: boolean;
}

export interface Catalogo {
	success: boolean;
	criterios: Criterio[];
	patrones: Patron[];
	indices: IndiceMotor[];
	generadores: string[];
}

const BASE = "/api/previsional-catalogo";

export const leerCatalogo = async (): Promise<Catalogo> => (await adminAxios.get<Catalogo>(BASE)).data;

export const guardarEntrada = async (entrada: Partial<Criterio> | Partial<Patron>): Promise<Catalogo> =>
	(await adminAxios.put<Catalogo>(`${BASE}/${entrada.tipo}/${entrada.id}`, entrada)).data;

export const habilitarEntrada = async (tipo: TipoEntrada, id: string, habilitado: boolean): Promise<Catalogo> =>
	(await adminAxios.patch<Catalogo>(`${BASE}/${tipo}/${id}/habilitado`, { habilitado })).data;

/** Vuelve una entrada de fábrica a su original, o borra una creada en el panel. */
export const quitarEntrada = async (tipo: TipoEntrada, id: string): Promise<Catalogo> =>
	(await adminAxios.delete<Catalogo>(`${BASE}/${tipo}/${id}`)).data;

/** Mensajes del hub cuando rechaza un guardado (400 con `errores`). */
export const erroresDe = (e: any): string[] => {
	const d = e?.response?.data;
	if (Array.isArray(d?.errores) && d.errores.length) return d.errores;
	return [d?.message || e?.message || "No se pudo completar la operación"];
};

export const periodoCorto = (p?: string | null) => (p ? `${Number(p.slice(5, 7))}/${p.slice(0, 4)}` : "haber inicial");
