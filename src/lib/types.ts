export interface ApiResponse<T> {
  code: number;
  msg: string;
  error?: string;
  errorCode?: string;
  data: T | null;
}

export interface MobileBusinessCapabilities {
  kitchenKdsEnabled: boolean;
  tablesEnabled: boolean;
  quickSaleEnabled: boolean;
  barDispatchTicketEnabled: boolean;
  deliveryEnabled: boolean;
  carryEnabled: boolean;
  counterOrderTypeEnabled: boolean;
  defaultOrderView: "SUMMARY" | "ROUNDS";
  inventoryEnabled: boolean;
}

export const DEFAULT_MOBILE_CAPABILITIES: MobileBusinessCapabilities = {
  kitchenKdsEnabled: true,
  tablesEnabled: true,
  quickSaleEnabled: false,
  barDispatchTicketEnabled: false,
  deliveryEnabled: true,
  carryEnabled: true,
  counterOrderTypeEnabled: false,
  defaultOrderView: "SUMMARY",
  inventoryEnabled: true,
};

export function resolveMobileCapabilities(
  source?: {
    businessType?: string;
    capabilities?: Partial<MobileBusinessCapabilities> | null;
  } | null
): MobileBusinessCapabilities {
  const bType = String(source?.businessType ?? "").toUpperCase();
  const fallbackView: "SUMMARY" | "ROUNDS" =
    bType === "BAR" || bType === "GASTROBAR" ? "ROUNDS" : "SUMMARY";
  return {
    ...DEFAULT_MOBILE_CAPABILITIES,
    defaultOrderView: fallbackView,
    ...(source?.capabilities ?? {}),
  };
}

export function getMobileOrderStatusLabel(
  paramStatus: string | undefined,
  fallbackName: string,
  kitchenKdsEnabled: boolean
): string {
  if (kitchenKdsEnabled) return fallbackName;
  const status = String(paramStatus ?? "").toUpperCase();
  if (status === "DELIVERED") return "Abierta";
  if (status === "PENDING") return "Por despachar";
  return fallbackName;
}

export interface ConnectionInfo {
  version: number;
  host: string;
  hosts: string[];
  port: number;
  clientId: string | null;
  clientName: string | null;
  clientLogo?: string | null;
  terminalMode?: string;
  terminalName?: string;
  duplicateBlocked?: boolean;
  businessType?: string;
  capabilities?: Partial<MobileBusinessCapabilities>;
  qr: string;
}

export interface QrPayload {
  v: number;
  host: string;
  ip?: string;
  hosts?: string[];
  port: number;
  clientId: string;
  clientName: string;
}

export interface ValidateClientData {
  idCliente: string;
  name: string;
  imagePath: string | null;
}

export interface SessionUser {
  userId: number;
  username: string;
  role: number;
  name?: string;
  changePin: boolean;
  token: string;
}

export interface LoginPayload {
  idClient: string;
  userClient: string;
  passClient: string;
  pin?: string;
  mode?: "pin" | "password";
}

export interface JwtPayload {
  id: string;
  username: string;
  role: number;
}

export interface ProductCategoryDTO {
  id: number;
  name: string;
  urlImage: string | null;
  imagePath: string | null;
  sortOrder?: number;
}

export interface ProductDTO {
  id: number;
  name: string;
  description: string | null;
  urlImage: string | null;
  imagePath: string | null;
  productCategory: ProductCategoryDTO;
}

export interface MenuItemDTO {
  id: number;
  menuId: number;
  product: ProductDTO;
  price: string;
}

export interface MenuDTO {
  id: number;
  name: string;
  menuItems: MenuItemDTO[];
}

export interface OrderTypeParamsDTO {
  id: number;
  value: string;
  valueType: string;
  definition: {
    id: number;
    code: string;
    name: string;
    description: string;
  } | null;
}

export interface OrderTypeDTO {
  id: number;
  description: string | null;
  name: string;
  colorLabel: string;
  paramType: string;
  parameters: OrderTypeParamsDTO[];
}

export interface TableDTO {
  id: number;
  name: string;
  seats: number;
  statusTab: "OCCUPIED" | "FREE" | string;
  locationId?: number | null;
  locationName?: string | null;
}

export interface ItemStatusDTO {
  id: number;
  name: string;
  description: string;
  sequence: number;
  paramStatus: string;
}

export interface OrderStatusDTO {
  id: number;
  name: string;
  description: string;
  sequence: number;
  paramPanel: boolean;
  paramStatus: string;
}

export interface OrderMetadataDTO {
  nameCustomer?: string;
  notesOrder?: string;
}

export interface OrderItemDTO {
  id: string;
  localId: number;
  roundNumber?: number;
  roundNote?: string | null;
  quantity: number;
  notes: string;
  userId?: number;
  addedByName?: string | null;
  createdAt?: string;
  menuItem: MenuItemDTO;
  itemStatus: ItemStatusDTO;
}

export interface OrderDTO {
  id: string;
  localNumber: number;
  customerId: number;
  total: number;
  totalV: number;
  userId: number;
  createdAt: string;
  updatedAt: string;
  type: OrderTypeDTO;
  guestCustomer?: {
    id: number;
    name: string;
    address: string;
    phone: string;
    codCity: number;
  } | null;
  orderStatus: OrderStatusDTO | null;
  table: TableDTO | null;
  items: OrderItemDTO[];
  metadataOrder: OrderMetadataDTO[];
}

export interface CreateOrderItem {
  menuItemId: number;
  quantity: number;
  notes?: string;
}

export interface WebOrderDraftItemDTO {
  menuItemId: number;
  quantity: number;
  notes?: string;
}

export interface WebOrderDraftDTO {
  code: string;
  ref: string | null;
  channel: "ONSITE" | "REMOTE";
  orderType: "ONSITE" | "DELIVERY" | "CARRY";
  menuId: number;
  items: WebOrderDraftItemDTO[];
  notes: string | null;
  customerName: string | null;
  customerPhone: string | null;
  customerAddress: string | null;
  suggestedTable?: string | null;
  expiresAt: string;
}

export interface CreateOrderDTO {
  customerId: number;
  orderType: number;
  tableId?: number;
  name?: string;
  address?: string;
  codCity?: number;
  phone?: string;
  notes?: string;
  roundNote?: string;
  userId: number;
  clientRef?: string;
  qrRefs?: string[];
  allowDuplicateQr?: boolean;
  draftCode?: string;
  items: CreateOrderItem[];
}

export const ORDER_CONST = {
  ONSITE: "ONSITE",
  DELIVERY: "DELIVERY",
  CARRY: "CARRY",
  COUNTER: "COUNTER",
  PENDING: "PENDING",
  PREPARATION: "PREPARATION",
  READY: "READY",
  DELIVERED: "DELIVERED",
  CANCELED: "CANCELED",
  INVOICED: "INVOICED",
} as const;

export interface CartItem {
  menuItem: MenuItemDTO;
  quantity: number;
  notes: string;
}