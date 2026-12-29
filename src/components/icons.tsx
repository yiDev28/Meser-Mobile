import type { ComponentType } from "react";
import {
  AlertTriangle,
  Armchair,
  ArrowLeft,
  ArrowRight,
  BellRing,
  CheckCheck,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ChevronRight,
  Clock,
  CloudOff,
  ConciergeBell,
  Download,
  FileCheck2,
  FileText,
  Hash,
  Home,
  Info,
  LayoutGrid,
  LayoutList,
  Link2,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Minus,
  Monitor,
  Moon,
  Phone,
  Plus,
  QrCode,
  ReceiptText,
  RefreshCw,
  Search,
  Send,
  ShoppingBag,
  ShoppingCart,
  Store,
  Sun,
  Trash2,
  User,
  Users,
  Utensils,
  Wifi,
  X,
  XCircle,
  type LucideProps,
} from "lucide-react";

export type IconComponent = ComponentType<LucideProps>;

export function ArrowBackIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <ArrowLeft strokeWidth={strokeWidth} {...props} />;
}
export function AddIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <Plus strokeWidth={strokeWidth} {...props} />;
}
export function ChairIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <Armchair strokeWidth={strokeWidth} {...props} />;
}
export function CheckCircleIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <CheckCircle2 strokeWidth={strokeWidth} {...props} />;
}
export function CloseIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <X strokeWidth={strokeWidth} {...props} />;
}
export function DeleteIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <Trash2 strokeWidth={strokeWidth} {...props} />;
}
export function DownloadIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <Download strokeWidth={strokeWidth} {...props} />;
}
export function ChevronDownIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <ChevronDown strokeWidth={strokeWidth} {...props} />;
}
export function ChevronRightIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <ChevronRight strokeWidth={strokeWidth} {...props} />;
}
export function ClockIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <Clock strokeWidth={strokeWidth} {...props} />;
}
export function CloudOffIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <CloudOff strokeWidth={strokeWidth} {...props} />;
}
export function HashIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <Hash strokeWidth={strokeWidth} {...props} />;
}
export function HomeIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <Home strokeWidth={strokeWidth} {...props} />;
}
export function InfoIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <Info strokeWidth={strokeWidth} {...props} />;
}
export function ViewListIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <LayoutList strokeWidth={strokeWidth} {...props} />;
}
export function ViewGridIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <LayoutGrid strokeWidth={strokeWidth} {...props} />;
}
export function LinkIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <Link2 strokeWidth={strokeWidth} {...props} />;
}
export function ListIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <ReceiptText strokeWidth={strokeWidth} {...props} />;
}
export function LocationIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <MapPin strokeWidth={strokeWidth} {...props} />;
}
export function LockIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <Lock strokeWidth={strokeWidth} {...props} />;
}
export function LoginIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <LogIn strokeWidth={strokeWidth} {...props} />;
}
export function LogoutIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <LogOut strokeWidth={strokeWidth} {...props} />;
}
export function PersonIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <User strokeWidth={strokeWidth} {...props} />;
}
export function PhoneIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <Phone strokeWidth={strokeWidth} {...props} />;
}
export function TableIcon({ strokeWidth = 1.9, className, ...props }: LucideProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <path d="M5 10h14" />
      <path d="M12 10v9" />
      <path d="M9 19h6" />
      <path d="M2.5 8v11" />
      <path d="M2.5 14h3.5v5" />
      <path d="M21.5 8v11" />
      <path d="M21.5 14h-3.5v5" />
    </svg>
  );
}
export function UsersIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <Users strokeWidth={strokeWidth} {...props} />;
}
export function MinusIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <Minus strokeWidth={strokeWidth} {...props} />;
}
export function NextIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <ArrowRight strokeWidth={strokeWidth} {...props} />;
}
export function NotesIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <FileText strokeWidth={strokeWidth} {...props} />;
}
export function SendIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <Send strokeWidth={strokeWidth} {...props} />;
}
export function ReceiptIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <ReceiptText strokeWidth={strokeWidth} {...props} />;
}
export function ShoppingCartIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <ShoppingCart strokeWidth={strokeWidth} {...props} />;
}
export function WifiIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <Wifi strokeWidth={strokeWidth} {...props} />;
}
export function QrCodeScannerIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <QrCode strokeWidth={strokeWidth} {...props} />;
}
export function RefreshIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <RefreshCw strokeWidth={strokeWidth} {...props} />;
}
export function RestaurantIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <Utensils strokeWidth={strokeWidth} {...props} />;
}
export function SearchIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <Search strokeWidth={strokeWidth} {...props} />;
}
export function WarningIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <AlertTriangle strokeWidth={strokeWidth} {...props} />;
}
export function MapPinIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <MapPin strokeWidth={strokeWidth} {...props} />;
}

export function SunIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <Sun strokeWidth={strokeWidth} {...props} />;
}
export function MoonIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <Moon strokeWidth={strokeWidth} {...props} />;
}
export function MonitorIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <Monitor strokeWidth={strokeWidth} {...props} />;
}

function DeliveryIcon({ strokeWidth = 2, className, ...props }: LucideProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <circle cx="5.5" cy="17.5" r="2.5" />
      <circle cx="18.5" cy="17.5" r="2.5" />
      <rect x="2.5" y="7" width="6.5" height="5" rx="1" />
      <path d="M9 12h4.2l2.3-4.5H18" />
      <path d="M15.5 7.5 18 15" />
      <path d="M8 17.5h6.5l1.5-3.5H11l-1.2-2" />
      <path d="M18 10.5h2" />
    </svg>
  );
}
function CarryIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <ShoppingBag strokeWidth={strokeWidth} {...props} />;
}
function PendingStatusIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <ConciergeBell strokeWidth={strokeWidth} {...props} />;
}
function PreparationStatusIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <ChefHat strokeWidth={strokeWidth} {...props} />;
}
function ReadyStatusIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <BellRing strokeWidth={strokeWidth} {...props} />;
}
function DeliveredStatusIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <CheckCheck strokeWidth={strokeWidth} {...props} />;
}
function CanceledStatusIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <XCircle strokeWidth={strokeWidth} {...props} />;
}
function InvoicedStatusIcon({ strokeWidth = 2, ...props }: LucideProps) {
  return <FileCheck2 strokeWidth={strokeWidth} {...props} />;
}

export const ORDER_TYPE_ICONS: Record<string, IconComponent> = {
  ONSITE: TableIcon,
  DELIVERY: DeliveryIcon,
  CARRY: CarryIcon,
  COUNTER: Store,
};

export const ORDER_STATUS_ICONS: Record<string, IconComponent> = {
  PENDING: PendingStatusIcon,
  PREPARATION: PreparationStatusIcon,
  READY: ReadyStatusIcon,
  DELIVERED: DeliveredStatusIcon,
  CANCELED: CanceledStatusIcon,
  INVOICED: InvoicedStatusIcon,
};

export function OrderTypeIcon({ type, className = "w-5 h-5" }: { type: string; className?: string }) {
  const Cmp = ORDER_TYPE_ICONS[type] ?? RestaurantIcon;
  return <Cmp className={className} />;
}

export function OrderStatusIcon({
  status,
  className = "w-5 h-5",
}: {
  status: string;
  className?: string;
}) {
  const Cmp = ORDER_STATUS_ICONS[status] ?? WarningIcon;
  return <Cmp className={className} />;
}
