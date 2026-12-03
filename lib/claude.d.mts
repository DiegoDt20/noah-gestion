export const MODELO_CLAUDE: string;
export function estadoClaude(): { configurada: boolean; modelo: string };
export class ErrorClaude extends Error { status: number; reintentar: number; constructor(message: string, status?: number, reintentar?: number); }
export function enviarMensajes(cuerpo: Record<string, unknown>, opciones?: { espera?: number }): Promise<any>;
export function consultarClaude(opciones: { sistema: string; datos: unknown; esquema: object }): Promise<any>;
export const esquemaAsistente: object;
export const esquemaContraste: object;
