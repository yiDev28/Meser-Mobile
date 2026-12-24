import { getDeviceName, getOrCreateDeviceId } from "./storage";
import type {
  ApiResponse,
  ConnectionInfo,
  CreateOrderDTO,
  CreateOrderItem,
  MenuDTO,
  OrderDTO,
  OrderTypeDTO,
  ProductCategoryDTO,
  SessionUser,
  TableDTO,
  ValidateClientData,
  WebOrderDraftDTO,
} from "./types";

const TIMEOUT_MS = 8000;
export const TABLE_OCCUPIED_CODE = 409;

export class ApiError extends Error {
  status: number;
  code: number;
  errorCode?: string;
  constructor(message: string, status = 0, code = 0, errorCode?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.errorCode = errorCode;
  }
}

export function buildBaseUrl(host: string, port: number): string {
  const cleanHost = host.trim().replace(/\/+$/, "");
  return `http://${cleanHost}:${port}/api`;
}

export function imageUrl(baseUrl: string, path: string | null | undefined): string {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) {
    try {
      const u = new URL(path);
      const apiIdx = u.pathname.indexOf("/api/");
      if (apiIdx === 0) {
        return `${baseUrl}${u.pathname.slice("/api".length)}${u.search}`;
      }
      if (u.hostname === "localhost" || u.hostname === "127.0.0.1") {
        return `${baseUrl}${u.pathname}${u.search}`;
      }
      return path;
    } catch {
      return path;
    }
  }
  return `${baseUrl}/${path.replace(/^\//, "")}`;
}

export function resolveClientLogoUrl(
  baseUrl: string,
  clientLogo: string | null | undefined,
  clientId?: string | null
): string | null {
  const trimmedLogo = (clientLogo ?? "").trim();
  if (trimmedLogo && !/^[a-zA-Z]:[\\/]/.test(trimmedLogo)) {
    const resolved = imageUrl(baseUrl, trimmedLogo);
    if (resolved) return resolved;
  }
  const trimmedId = (clientId ?? "").trim();
  if (trimmedId) {
    return `${baseUrl}/images/client-logos/${encodeURIComponent(trimmedId)}_logo.png`;
  }
  return null;
}

export type NetworkFailureHandler = (failedBaseUrl: string) => Promise<string | null>;

export class ApiClient {
  private baseUrl: string;
  private token: string | null = null;
  private onNetworkFailure: NetworkFailureHandler | null = null;

  constructor(baseUrl: string, onNetworkFailure?: NetworkFailureHandler | null) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.onNetworkFailure = onNetworkFailure ?? null;
  }

  setBaseUrl(baseUrl: string): void {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  setNetworkFailureHandler(handler: NetworkFailureHandler | null): void {
    this.onNetworkFailure = handler;
  }

  setToken(token: string | null): void {
    this.token = token;
  }

  get base(): string {
    return this.baseUrl;
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    allowRediscovery = true
  ): Promise<ApiResponse<T>> {
    const deviceId = await getOrCreateDeviceId();
    const deviceName = getDeviceName();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const attemptBaseUrl = this.baseUrl;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "x-device-id": deviceId,
      "x-device-type": "MOBILE",
      "x-device-name": deviceName,
    };
    if (this.token) headers["Authorization"] = `Bearer ${this.token}`;

    const tryRediscoverAndRetry = async (): Promise<ApiResponse<T> | null> => {
      if (!allowRediscovery || !this.onNetworkFailure) return null;
      const nextBaseUrl = await this.onNetworkFailure(attemptBaseUrl);
      if (!nextBaseUrl) return null;
      this.baseUrl = nextBaseUrl.replace(/\/+$/, "");
      return this.request<T>(method, path, body, false);
    };

    let res: Response;
    try {
      res = await fetch(`${attemptBaseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error) {
      clearTimeout(timeout);
      const retried = await tryRediscoverAndRetry();
      if (retried) return retried;
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new ApiError("Tiempo de espera agotado. Verifica que el desktop esté encendido.", 0);
      }
      throw new ApiError("No se pudo conectar al servidor. Verifica la IP y la red.", 0);
    }
    clearTimeout(timeout);

    if (res.status === 503) {
      const retried = await tryRediscoverAndRetry();
      if (retried) return retried;
    }

    if (res.status === 204) {
      return { code: 0, msg: "OK", data: null };
    }

    let payload: ApiResponse<T>;
    try {
      payload = (await res.json()) as ApiResponse<T>;
    } catch {
      throw new ApiError(`Respuesta no válida (${res.status})`, res.status);
    }

    if (res.status === 401 || res.status === 403) {
      throw new ApiError(
        payload.msg || payload.error || "No autorizado",
        res.status,
        typeof payload.code === "number" ? payload.code : 0,
        typeof payload.errorCode === "string" ? payload.errorCode : undefined
      );
    }

    if (!res.ok) {
      throw new ApiError(
        payload.msg || payload.error || `Error ${res.status}`,
        res.status,
        typeof payload.code === "number" ? payload.code : 0,
        typeof payload.errorCode === "string" ? payload.errorCode : undefined
      );
    }

    return payload;
  }

  private guard<T>(payload: ApiResponse<T>): T {
    if (payload.code !== 0 || payload.data === null) {
      const status = payload.code === TABLE_OCCUPIED_CODE ? 409 : 400;
      throw new ApiError(payload.msg || "Error del servidor", status, payload.code);
    }
    return payload.data;
  }

  getInfo(): Promise<ConnectionInfo> {
    return this.request<ConnectionInfo>("GET", "/info").then((p) => this.guard(p));
  }

  validateNIT(idNumber: string): Promise<ValidateClientData> {
    return this.request<ValidateClientData>("POST", "/config/validate", { idNumber }).then((p) =>
      this.guard(p)
    );
  }

  login(payload: {
    idClient: string;
    userClient: string;
    passClient: string;
    pin?: string;
    mode: "pin" | "password";
  }): Promise<SessionUser> {
    return this.request<SessionUser>("POST", "/auth/login", payload).then((p) => this.guard(p));
  }

  changePin(userId: number, newPin: string): Promise<void> {
    return this.request<null>("POST", "/auth/change-pin", { userId, newPin }).then((p) => {
      if (p.code !== 0) throw new ApiError(p.msg, 400, p.code);
    });
  }

  getMenu(): Promise<MenuDTO> {
    return this.request<MenuDTO>("GET", "/orders/menu").then((p) => this.guard(p));
  }

  getOrderTypes(): Promise<OrderTypeDTO[]> {
    return this.request<OrderTypeDTO[]>("GET", "/orders/type").then((p) => this.guard(p));
  }

  getTables(): Promise<TableDTO[]> {
    return this.request<TableDTO[]>("GET", "/orders/tables").then((p) => this.guard(p));
  }

  getCategories(): Promise<ProductCategoryDTO[]> {
    return this.request<ProductCategoryDTO[]>("GET", "/orders/categories").then((p) => this.guard(p));
  }

  getCurrentOrders(): Promise<OrderDTO[]> {
    return this.request<OrderDTO[]>("GET", "/orders/panel").then((p) => this.guard(p));
  }

  getActiveOrders(): Promise<OrderDTO[]> {
    return this.request<OrderDTO[]>("GET", "/orders/sales").then((p) => this.guard(p));
  }

  addItemsToOrder(
    orderId: string,
    items: CreateOrderItem[],
    userId: number,
    roundNote?: string
  ): Promise<OrderDTO> {
    return this.request<OrderDTO>(
      "POST",
      `/orders/${encodeURIComponent(orderId)}/items`,
      { items, userId, ...(roundNote?.trim() ? { roundNote: roundNote.trim() } : {}) }
    ).then((p) => this.guard(p));
  }

  printPreBill(orderId: string, mode: "summary" | "rounds"): Promise<null> {
    return this.request<null>(
      "POST",
      `/orders/${encodeURIComponent(orderId)}/prebill`,
      { mode }
    ).then((p) => {
      if (p.code !== 0) {
        throw new ApiError(p.msg || "No se pudo imprimir la precuenta", p.code === 403 ? 403 : 400, p.code);
      }
      return null;
    });
  }

  getOrder(id: string): Promise<OrderDTO> {
    return this.request<OrderDTO>(`GET`, `/orders/${id}`).then((p) => this.guard(p));
  }

  createOrder(order: CreateOrderDTO): Promise<OrderDTO> {
    return this.request<OrderDTO>("POST", "/orders", order).then((p) => this.guard(p));
  }

  lookupWebOrderDraft(code: string): Promise<WebOrderDraftDTO> {
    return this.request<WebOrderDraftDTO>(
      "GET",
      `/orders/web-draft/${encodeURIComponent(code)}`
    ).then((p) => this.guard(p));
  }

  advanceOrderStatus(orderId: string): Promise<OrderDTO> {
    return this.request<OrderDTO>("POST", `/orders/${orderId}/advance`).then((p) => this.guard(p));
  }
}