// Casos de liquidación previsional sueltos: precios de la oferta, compras acreditadas solas y acreditación manual.
// Hub: admin-api /api/previsional-creditos (services/previsionalCreditosService.js).
import adminAxios from "utils/adminAxios";

export interface CuentaConCreditos {
	userId: string;
	email: string | null;
	acreditados: number;
	saldo: number;
	ultimaAcreditacion: string;
}

export interface Acreditacion {
	_id: string;
	cantidad: number;
	restantes: number;
	venceEl: string;
	origen: "manual" | "stripe";
	referencia?: string;
	nota?: string;
	anuladaEl?: string | null;
	createdAt: string;
}

export interface UsoCredito {
	_id: string;
	createdAt: string;
	gratisHasta?: string | null;
	veces: number;
	ultimaVez: string;
}

export interface DetalleCreditos {
	userId: string;
	email: string;
	saldo: number;
	venceEl: string | null;
	diasVariantes: number;
	acreditaciones: Acreditacion[];
	usos: UsoCredito[];
}

export interface ConfigCreditos {
	diasVariantes: number;
	mesesVigencia: number;
}

/** Lo que se ofrece en la app. El precio se define en el hub: por defecto (`paquetes`) y, opcional, por plan (`porPlan`). */
export interface PaqueteCasos {
	casos: number;
	precioUsd: number;
}
export type PlanId = "free" | "standard" | "pro" | "premium";
export interface OfertaCasos {
	vender: boolean;
	paquetes: PaqueteCasos[];
	stripeProductId?: { development?: string; production?: string };
	porPlan?: Partial<Record<PlanId, PaqueteCasos[]>>;
}

export async function listarCreditos(): Promise<{ data: CuentaConCreditos[]; config: ConfigCreditos; oferta: OfertaCasos }> {
	const res = await adminAxios.get("/api/previsional-creditos");
	return { data: res.data.data, config: res.data.config, oferta: res.data.oferta || { vender: false, paquetes: [] } };
}

export async function guardarOferta(oferta: OfertaCasos): Promise<OfertaCasos> {
	const res = await adminAxios.put("/api/previsional-creditos/oferta", oferta);
	return res.data.data;
}

export async function detalleCreditos(email: string): Promise<DetalleCreditos> {
	const res = await adminAxios.get("/api/previsional-creditos/cuenta", { params: { email } });
	return res.data.data;
}

export async function acreditarCreditos(body: {
	email: string;
	cantidad: number;
	meses?: number;
	nota?: string;
	referencia?: string;
}): Promise<void> {
	await adminAxios.post("/api/previsional-creditos", body);
}

export async function anularAcreditacion(id: string): Promise<void> {
	await adminAxios.delete(`/api/previsional-creditos/${id}`);
}
