/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { BaseAppComponent } from '../../context/AppContext';
import { mockDb } from '../../db/mockDb';
import { auditService } from '../../services/auditService';
import { CurrencyFormatter, DateTimeHelper } from '../../utils/helpers';
import { ModuleSummaryPdfGenerator } from '../../utils/pdfGenerator';
import { AuditLogEntry, AuditSummaryData } from '../../types';
import {
  FileBarChart2,
  FileDown,
  FileSpreadsheet,
  Search,
  RotateCcw,
  ShieldAlert,
  TrendingUp,
  Calendar,
  ShoppingCart,
  Package,
  DollarSign,
  Truck,
  Scissors,
  Users,
  UserCheck,
  MessageSquare,
  Settings,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

export type ReportModuleId =
  | 'dashboard'
  | 'agenda'
  | 'compras'
  | 'inventario'
  | 'caja'
  | 'proveedores'
  | 'servicios'
  | 'barberos'
  | 'clientes'
  | 'whatsapp'
  | 'parametrizacion'
  | 'logs';

interface ReportKpiItem {
  label: string;
  value: string;
  helper?: string;
}

interface ReportChartPoint {
  name: string;
  valor: number;
}

interface ComputedModuleReport {
  id: ReportModuleId;
  title: string;
  subtitle: string;
  supportsDateFilter: boolean;
  kpis: ReportKpiItem[];
  columns: string[];
  numericColIndices: number[];
  rows: string[][];
  totalsRow?: string[];
  chartTitle?: string;
  chartValueLabel?: string;
  chartData?: ReportChartPoint[];
}

interface ReportsAdminState {
  activeModule: ReportModuleId;
  dateFrom: string;
  dateTo: string;
  searchQuery: string;
  auditSummary: AuditSummaryData | null;
  auditLogs: AuditLogEntry[];
  isLoadingAudit: boolean;
  auditError: string;
}

class CsvReportExporter {
  public static download(fileName: string, columns: string[], rows: string[][], totalsRow?: string[]): void {
    const escapeCell = (val: string): string => {
      const normalized = String(val ?? '').replace(/\r?\n/g, ' ');
      if (normalized.includes('"') || normalized.includes(',') || normalized.includes(';')) {
        return `"${normalized.replace(/"/g, '""')}"`;
      }
      return normalized;
    };

    const allRows = totalsRow ? [columns, ...rows, totalsRow] : [columns, ...rows];
    const csvContent = '\uFEFF' + allRows.map(row => row.map(escapeCell).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', fileName.endsWith('.csv') ? fileName : `${fileName}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
}

export class ReportsAdmin extends BaseAppComponent<{}, ReportsAdminState> {
  private static readonly MODULE_TABS: Array<{
    id: ReportModuleId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: TrendingUp },
    { id: 'agenda', label: 'Agenda', icon: Calendar },
    { id: 'compras', label: 'Compras', icon: ShoppingCart },
    { id: 'inventario', label: 'Inventario', icon: Package },
    { id: 'caja', label: 'Caja', icon: DollarSign },
    { id: 'proveedores', label: 'Proveedores', icon: Truck },
    { id: 'servicios', label: 'Servicios', icon: Scissors },
    { id: 'barberos', label: 'Barberos', icon: Users },
    { id: 'clientes', label: 'Clientes', icon: UserCheck },
    { id: 'whatsapp', label: 'WhatsApp', icon: MessageSquare },
    { id: 'parametrizacion', label: 'Parametrización', icon: Settings },
    { id: 'logs', label: 'Logs', icon: ShieldAlert },
  ];

  private static readonly DAY_LABELS: Record<string, string> = {
    monday: 'Lunes',
    tuesday: 'Martes',
    wednesday: 'Miércoles',
    thursday: 'Jueves',
    friday: 'Viernes',
    saturday: 'Sábado',
    sunday: 'Domingo',
  };

  private static readonly STATUS_LABELS: Record<string, string> = {
    pending: 'Pendiente',
    confirmed: 'Confirmada',
    completed: 'Completada',
    cancelled: 'Cancelada',
    'no-show': 'No asistió',
  };

  private static readonly PAYMENT_LABELS: Record<string, string> = {
    cash: 'Efectivo',
    card: 'Tarjeta',
    transfer: 'Transferencia / QR',
    mixed: 'Mixto',
    credit: 'Crédito',
  };

  constructor(props: {}) {
    super(props);
    this.state = {
      activeModule: 'dashboard',
      dateFrom: '',
      dateTo: '',
      searchQuery: '',
      auditSummary: null,
      auditLogs: [],
      isLoadingAudit: false,
      auditError: '',
    };
  }

  public componentDidMount(): void {
    if (this.isStrictlyAdmin()) {
      void this.loadAuditSnapshot();
    }
  }

  private isStrictlyAdmin(): boolean {
    const { isAdminAuthenticated, currentRole, authenticatedRole } = this.app;
    return Boolean(isAdminAuthenticated && currentRole === 'admin' && authenticatedRole === 'admin');
  }

  private loadAuditSnapshot = async (): Promise<void> => {
    this.setState({ isLoadingAudit: true, auditError: '' });
    try {
      const [summary, logsRes] = await Promise.all([
        auditService.fetchSummary(),
        auditService.fetchLogs({ limit: 80, offset: 0 }),
      ]);
      this.setState({
        auditSummary: summary,
        auditLogs: logsRes.logs,
        isLoadingAudit: false,
      });
    } catch (err: any) {
      this.setState({
        isLoadingAudit: false,
        auditError: err?.message || 'No se pudo consultar db_barberia_logs.',
      });
    }
  };

  private isWithinDateRange(rawDate: string | undefined): boolean {
    const { dateFrom, dateTo } = this.state;
    if (!dateFrom && !dateTo) return true;
    const normalized = (rawDate || '').slice(0, 10);
    if (!normalized) return false;
    if (dateFrom && normalized < dateFrom) return false;
    if (dateTo && normalized > dateTo) return false;
    return true;
  }

  private getEffectiveBranchName(): string {
    const { branches, selectedBranchId, companyInfo } = this.app;
    const active = branches.find(b => b.id === selectedBranchId) || branches[0];
    if (active?.id === branches[0]?.id) {
      return companyInfo.branchName?.trim() || companyInfo.name || active?.name || 'Sucursal Principal';
    }
    return active?.name || 'Sucursal Principal';
  }

  private getPeriodLabel(supportsDateFilter: boolean): string {
    const { dateFrom, dateTo } = this.state;
    if (!supportsDateFilter || (!dateFrom && !dateTo)) return 'Todo el historial';
    if (dateFrom && dateTo) return `Del ${dateFrom} al ${dateTo}`;
    if (dateFrom) return `Desde ${dateFrom}`;
    return `Hasta ${dateTo}`;
  }

  private buildModuleReport(moduleId: ReportModuleId): ComputedModuleReport {
    const {
      selectedBranchId,
      appointments,
      sales,
      purchases,
      products,
      providers,
      services,
      employees,
      clients,
      companyInfo,
      branches,
      queueItems,
    } = this.app;
    const { auditSummary, auditLogs } = this.state;
    const currency = companyInfo.currencySymbol || 'Bs.';
    const fmtMoney = (val: number): string => CurrencyFormatter.format(val || 0);

    const branchAppointments = appointments.filter(
      a => (!a.branchId || a.branchId === selectedBranchId) && this.isWithinDateRange(a.date)
    );
    const branchSales = sales.filter(
      s => (!s.branchId || s.branchId === selectedBranchId) && this.isWithinDateRange(s.date || s.createdAt)
    );
    const branchPurchases = purchases.filter(
      p => (!p.branchId || p.branchId === selectedBranchId) && this.isWithinDateRange(p.date || p.createdAt)
    );
    const branchProducts = products.filter(p => !p.branchId || p.branchId === selectedBranchId);
    const branchEmployees = employees.filter(e => !e.branchId || e.branchId === selectedBranchId);
    const invTransactions = mockDb
      .getInventoryTransactions(selectedBranchId)
      .filter(t => this.isWithinDateRange(t.date));
    const cashSessions = mockDb.getCashSessions(selectedBranchId);

    switch (moduleId) {
      case 'dashboard': {
        const totalSalesAmt = branchSales.reduce((acc, s) => acc + (s.total || 0), 0);
        const totalPurchasesAmt = branchPurchases
          .filter(p => p.status !== 'cancelled')
          .reduce((acc, p) => acc + (p.total || 0), 0);
        const stockValueCost = branchProducts.reduce(
          (acc, p) => acc + Number(p.stock || 0) * Number(p.cost || 0),
          0
        );
        const completedApts = branchAppointments.filter(a => a.status === 'completed').length;
        const criticalItems = branchProducts.filter(p => Number(p.stock || 0) <= Number(p.minStock || 0)).length;
        const netMarginEstimate = totalSalesAmt - totalPurchasesAmt;

        const rows: string[][] = [
          ['Agenda', 'Citas registradas', String(branchAppointments.length), `${completedApts} completadas`],
          ['Caja / Ventas', 'Operaciones POS', String(branchSales.length), fmtMoney(totalSalesAmt)],
          ['Compras', 'Órdenes de compra', String(branchPurchases.length), fmtMoney(totalPurchasesAmt)],
          ['Inventario', 'Productos activos', String(branchProducts.length), `${fmtMoney(stockValueCost)} (costo)`],
          ['Inventario', 'Stock crítico', String(criticalItems), criticalItems > 0 ? 'Requiere reposición' : 'Óptimo'],
          ['Proveedores', 'Proveedores registrados', String(providers.length), `${providers.length} activos`],
          ['Servicios', 'Catálogo activo', String(services.length), 'Servicios configurados'],
          ['Barberos', 'Personal de sucursal', String(branchEmployees.length), `${branchEmployees.filter(e => e.role === 'barber').length} barberos`],
          ['Clientes', 'Base de clientes', String(clients.length), `${clients.filter(c => c.isRegistered).length} registrados`],
          ['Logs / Auditoría', 'Eventos registrados', String(auditSummary?.totalLogs ?? auditLogs.length), `${auditSummary?.activeTriggersCount ?? 0} triggers activos`],
        ];

        return {
          id: 'dashboard',
          title: 'Reporte Ejecutivo Consolidado',
          subtitle: 'Balance general por módulo operativo y administrativo de la sucursal.',
          supportsDateFilter: true,
          kpis: [
            { label: 'Ingresos POS', value: fmtMoney(totalSalesAmt), helper: `${branchSales.length} ventas` },
            { label: 'Compras Registradas', value: fmtMoney(totalPurchasesAmt), helper: `${branchPurchases.length} órdenes` },
            { label: 'Balance Neto', value: fmtMoney(netMarginEstimate), helper: 'Ventas menos compras' },
            { label: 'Valor Inventario', value: fmtMoney(stockValueCost), helper: `${branchProducts.length} productos` },
          ],
          columns: ['Módulo', 'Indicador Principal', 'Cantidad', 'Valor / Estado'],
          numericColIndices: [2, 3],
          rows,
          chartTitle: 'Comparativa Económica Consolidada',
          chartValueLabel: currency,
          chartData: [
            { name: 'Ventas POS', valor: Number(totalSalesAmt.toFixed(2)) },
            { name: 'Compras', valor: Number(totalPurchasesAmt.toFixed(2)) },
            { name: 'Stock Costo', valor: Number(stockValueCost.toFixed(2)) },
            { name: 'Citas Comp.', valor: Number(branchAppointments.filter(a => a.status === 'completed').reduce((acc, a) => acc + (a.price || 0), 0).toFixed(2)) },
          ],
        };
      }

      case 'agenda': {
        const completed = branchAppointments.filter(a => a.status === 'completed');
        const cancelled = branchAppointments.filter(a => a.status === 'cancelled' || a.status === 'no-show');
        const confirmed = branchAppointments.filter(a => a.status === 'confirmed' || a.status === 'pending');
        const totalRevenue = completed.reduce((acc, a) => acc + (a.price || 0), 0);
        const totalScheduledVal = branchAppointments
          .filter(a => a.status !== 'cancelled')
          .reduce((acc, a) => acc + (a.price || 0), 0);

        const rows = branchAppointments
          .slice()
          .sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`))
          .map(apt => {
            const client = clients.find(c => c.id === apt.clientId);
            const emp = employees.find(e => e.id === apt.employeeId);
            const srv = services.find(s => s.id === apt.serviceId);
            return [
              apt.date || '',
              `${apt.startTime || ''} - ${apt.endTime || ''}`,
              client?.fullName || 'Cliente',
              emp?.fullName || 'Sin asignar',
              srv?.name || 'Servicio',
              ReportsAdmin.STATUS_LABELS[apt.status || 'pending'] || apt.status || '',
              fmtMoney(apt.price || 0),
            ];
          });

        const barberCounts = employees
          .filter(e => e.role === 'barber' || branchAppointments.some(a => a.employeeId === e.id))
          .map(emp => ({
            name: (emp.fullName || 'Barbero').split(' ')[0],
            valor: branchAppointments.filter(a => a.employeeId === emp.id && a.status !== 'cancelled').length,
          }));

        return {
          id: 'agenda',
          title: 'Reporte del Módulo Agenda',
          subtitle: `Detalle de citas agendadas y fila de espera activa (${queueItems.length} en espera).`,
          supportsDateFilter: true,
          kpis: [
            { label: 'Total Citas', value: String(branchAppointments.length), helper: `${confirmed.length} activas` },
            { label: 'Completadas', value: String(completed.length), helper: `${branchAppointments.length ? Math.round((completed.length / branchAppointments.length) * 100) : 0}% cumplimiento` },
            { label: 'Canceladas / Aus.', value: String(cancelled.length), helper: `${queueItems.length} en fila walk-in` },
            { label: 'Ingresos Citas', value: fmtMoney(totalRevenue), helper: `Proyectado: ${fmtMoney(totalScheduledVal)}` },
          ],
          columns: ['Fecha', 'Horario', 'Cliente', 'Barbero', 'Servicio', 'Estado', 'Importe'],
          numericColIndices: [1, 6],
          rows,
          totalsRow: ['TOTALES', `${branchAppointments.length} citas`, '', '', '', '', fmtMoney(totalScheduledVal)],
          chartTitle: 'Citas Activas por Barbero',
          chartValueLabel: 'Citas',
          chartData: barberCounts,
        };
      }

      case 'compras': {
        const activePurchases = branchPurchases.filter(p => p.status !== 'cancelled');
        const totalSpent = activePurchases.reduce((acc, p) => acc + (p.total || 0), 0);
        const totalUnits = activePurchases.reduce(
          (acc, p) => acc + (p.items || []).reduce((s, it) => s + Number(it.quantity || 0), 0),
          0
        );
        const pendingCount = branchPurchases.filter(p => p.status === 'pending').length;

        const rows = branchPurchases
          .slice()
          .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
          .map(pur => {
            const prov = providers.find(pr => pr.id === pur.providerId);
            const itemCount = (pur.items || []).reduce((acc, it) => acc + Number(it.quantity || 0), 0);
            return [
              pur.invoiceNumber || pur.id,
              (pur.date || pur.createdAt || '').slice(0, 10),
              prov?.name || 'Proveedor',
              ReportsAdmin.PAYMENT_LABELS[pur.paymentMethod || 'cash'] || pur.paymentMethod || '',
              String(itemCount),
              pur.status === 'completed' ? 'Completada' : pur.status === 'pending' ? 'Pendiente' : 'Cancelada',
              fmtMoney(pur.total || 0),
            ];
          });

        const byProvider = providers.map(pr => ({
          name: (pr.name || 'Proveedor').slice(0, 16),
          valor: Number(
            activePurchases
              .filter(p => p.providerId === pr.id)
              .reduce((acc, p) => acc + (p.total || 0), 0)
              .toFixed(2)
          ),
        }));

        return {
          id: 'compras',
          title: 'Reporte del Módulo Compras',
          subtitle: 'Facturas de abastecimiento, volumen de reposición e inversión por proveedor.',
          supportsDateFilter: true,
          kpis: [
            { label: 'Total Invertido', value: fmtMoney(totalSpent), helper: `${activePurchases.length} facturas válidas` },
            { label: 'Órdenes Totales', value: String(branchPurchases.length), helper: `${pendingCount} pendientes` },
            { label: 'Unidades Adquiridas', value: String(totalUnits), helper: 'Ítems ingresados' },
            { label: 'Ticket Promedio', value: fmtMoney(activePurchases.length ? totalSpent / activePurchases.length : 0), helper: 'Por factura' },
          ],
          columns: ['Factura', 'Fecha', 'Proveedor', 'Método Pago', 'Unidades', 'Estado', 'Total'],
          numericColIndices: [1, 4, 6],
          rows,
          totalsRow: ['TOTALES', `${branchPurchases.length} facturas`, '', '', String(totalUnits), '', fmtMoney(totalSpent)],
          chartTitle: 'Monto Comprado por Proveedor',
          chartValueLabel: currency,
          chartData: byProvider,
        };
      }

      case 'inventario': {
        const totalUnits = branchProducts.reduce((acc, p) => acc + Number(p.stock || 0), 0);
        const totalCostVal = branchProducts.reduce(
          (acc, p) => acc + Number(p.stock || 0) * Number(p.cost || 0),
          0
        );
        const totalRetailVal = branchProducts.reduce(
          (acc, p) => acc + Number(p.stock || 0) * Number(p.price || 0),
          0
        );
        const criticalCount = branchProducts.filter(
          p => Number(p.stock || 0) <= Number(p.minStock || 0)
        ).length;

        const rows = branchProducts.map(prod => {
          const prov = providers.find(pr => pr.id === prod.providerId);
          const stock = Number(prod.stock || 0);
          const minStock = Number(prod.minStock || 0);
          const cost = Number(prod.cost || 0);
          const price = Number(prod.price || 0);
          const valuation = stock * cost;
          return [
            prod.sku || prod.id,
            prod.name || 'Producto',
            prod.category || 'General',
            prov?.name || 'Sin proveedor',
            `${stock} (mín ${minStock})`,
            fmtMoney(cost),
            fmtMoney(price),
            stock <= minStock ? 'Crítico' : 'Óptimo',
            fmtMoney(valuation),
          ];
        });

        const categoryMap: Record<string, number> = {};
        branchProducts.forEach(p => {
          const cat = p.category || 'Otros';
          categoryMap[cat] = (categoryMap[cat] || 0) + Number(p.stock || 0) * Number(p.price || 0);
        });

        return {
          id: 'inventario',
          title: 'Reporte del Módulo Inventario',
          subtitle: `Existencias actuales, valorización y control de stock (${invTransactions.length} movimientos registrados).`,
          supportsDateFilter: false,
          kpis: [
            { label: 'Unidades en Stock', value: String(totalUnits), helper: `${branchProducts.length} SKUs activos` },
            { label: 'Valorización (Costo)', value: fmtMoney(totalCostVal), helper: 'Capital invertido' },
            { label: 'Valorización (Venta)', value: fmtMoney(totalRetailVal), helper: `Margen pot.: ${fmtMoney(totalRetailVal - totalCostVal)}` },
            { label: 'Alertas Stock Crítico', value: String(criticalCount), helper: criticalCount > 0 ? 'Requiere reposición' : 'Niveles saludables' },
          ],
          columns: ['SKU', 'Producto', 'Categoría', 'Proveedor', 'Existencia', 'Costo Unit.', 'Precio Venta', 'Estado', 'Valor Costo'],
          numericColIndices: [4, 5, 6, 8],
          rows,
          totalsRow: ['TOTALES', `${branchProducts.length} productos`, '', '', `${totalUnits} u.`, '', '', '', fmtMoney(totalCostVal)],
          chartTitle: 'Valorización Comercial por Categoría',
          chartValueLabel: currency,
          chartData: Object.entries(categoryMap).map(([name, valor]) => ({
            name,
            valor: Number(valor.toFixed(2)),
          })),
        };
      }

      case 'caja': {
        const totalSales = branchSales.reduce((acc, s) => acc + (s.total || 0), 0);
        const totalTips = branchSales.reduce((acc, s) => acc + (s.tip || 0), 0);
        const totalCommissions = branchSales.reduce((acc, s) => acc + (s.commissionPaid || 0), 0);
        const cashTotal = branchSales
          .filter(s => s.paymentMethod === 'cash')
          .reduce((acc, s) => acc + (s.total || 0), 0);
        const digitalTotal = branchSales
          .filter(s => s.paymentMethod === 'card' || s.paymentMethod === 'transfer' || s.paymentMethod === 'mixed')
          .reduce((acc, s) => acc + (s.total || 0), 0);

        const rows = branchSales
          .slice()
          .sort((a, b) => (b.date || b.createdAt || '').localeCompare(a.date || a.createdAt || ''))
          .map(s => {
            const client = clients.find(c => c.id === s.clientId);
            const emp = employees.find(e => e.id === (s.employeeId || s.cashierId));
            const datePart = (s.date || s.createdAt || '').slice(0, 10);
            return [
              s.id,
              datePart,
              client?.fullName || 'Cliente General',
              emp?.fullName || 'Sin asignar',
              ReportsAdmin.PAYMENT_LABELS[s.paymentMethod || 'cash'] || s.paymentMethod || '',
              fmtMoney(s.subtotal || 0),
              fmtMoney(s.tip || 0),
              fmtMoney(s.total || 0),
            ];
          });

        return {
          id: 'caja',
          title: 'Reporte del Módulo Caja y Ventas',
          subtitle: `Resumen de cobros POS, métodos de pago, comisiones y ${cashSessions.length} sesiones de caja.`,
          supportsDateFilter: true,
          kpis: [
            { label: 'Total Recaudado', value: fmtMoney(totalSales), helper: `${branchSales.length} ventas` },
            { label: 'Efectivo vs Digital', value: fmtMoney(cashTotal), helper: `Digital/Tarjeta: ${fmtMoney(digitalTotal)}` },
            { label: 'Propinas Acumuladas', value: fmtMoney(totalTips), helper: 'Incluidas en caja' },
            { label: 'Comisiones Generadas', value: fmtMoney(totalCommissions), helper: `${cashSessions.filter(c => c.status === 'open').length} caja(s) abierta(s)` },
          ],
          columns: ['Folio', 'Fecha', 'Cliente', 'Barbero', 'Método Pago', 'Subtotal', 'Propina', 'Total'],
          numericColIndices: [1, 5, 6, 7],
          rows,
          totalsRow: [
            'TOTALES',
            `${branchSales.length} ventas`,
            '',
            '',
            '',
            fmtMoney(branchSales.reduce((acc, s) => acc + (s.subtotal || 0), 0)),
            fmtMoney(totalTips),
            fmtMoney(totalSales),
          ],
          chartTitle: 'Ingresos por Método de Pago',
          chartValueLabel: currency,
          chartData: [
            { name: 'Efectivo', valor: Number(cashTotal.toFixed(2)) },
            {
              name: 'Tarjeta',
              valor: Number(
                branchSales
                  .filter(s => s.paymentMethod === 'card')
                  .reduce((acc, s) => acc + (s.total || 0), 0)
                  .toFixed(2)
              ),
            },
            {
              name: 'Transfer / QR',
              valor: Number(
                branchSales
                  .filter(s => s.paymentMethod === 'transfer')
                  .reduce((acc, s) => acc + (s.total || 0), 0)
                  .toFixed(2)
              ),
            },
            {
              name: 'Mixto',
              valor: Number(
                branchSales
                  .filter(s => s.paymentMethod === 'mixed')
                  .reduce((acc, s) => acc + (s.total || 0), 0)
                  .toFixed(2)
              ),
            },
          ],
        };
      }

      case 'proveedores': {
        const totalPurchasedAll = branchPurchases
          .filter(p => p.status !== 'cancelled')
          .reduce((acc, p) => acc + (p.total || 0), 0);

        const rows = providers.map(prov => {
          const provPurchases = branchPurchases.filter(
            p => p.providerId === prov.id && p.status !== 'cancelled'
          );
          const provAmount = provPurchases.reduce((acc, p) => acc + (p.total || 0), 0);
          const suppliedCount = branchProducts.filter(pr => pr.providerId === prov.id).length;
          return [
            prov.name || 'Proveedor',
            prov.contactName || 'N/A',
            prov.phone || 'N/A',
            prov.email || 'N/A',
            String(suppliedCount),
            String(provPurchases.length),
            fmtMoney(provAmount),
          ];
        });

        return {
          id: 'proveedores',
          title: 'Reporte del Módulo Proveedores',
          subtitle: 'Evaluación comercial de proveedores, productos suministrados y volumen comprado.',
          supportsDateFilter: true,
          kpis: [
            { label: 'Proveedores Activos', value: String(providers.length), helper: 'Directorio vigente' },
            { label: 'Órdenes Asociadas', value: String(branchPurchases.length), helper: 'En rango seleccionado' },
            { label: 'Compras Totales', value: fmtMoney(totalPurchasedAll), helper: 'Monto facturado' },
            { label: 'Productos Vinculados', value: String(branchProducts.filter(p => Boolean(p.providerId)).length), helper: 'En inventario' },
          ],
          columns: ['Proveedor', 'Contacto', 'Teléfono', 'Correo', 'Productos', 'Órdenes', 'Monto Comprado'],
          numericColIndices: [4, 5, 6],
          rows,
          totalsRow: ['TOTALES', '', '', '', String(branchProducts.filter(p => Boolean(p.providerId)).length), String(branchPurchases.length), fmtMoney(totalPurchasedAll)],
          chartTitle: 'Volumen de Compra por Proveedor',
          chartValueLabel: currency,
          chartData: providers.map(prov => ({
            name: (prov.name || 'Prov').slice(0, 18),
            valor: Number(
              branchPurchases
                .filter(p => p.providerId === prov.id && p.status !== 'cancelled')
                .reduce((acc, p) => acc + (p.total || 0), 0)
                .toFixed(2)
            ),
          })),
        };
      }

      case 'servicios': {
        const allSaleItems = mockDb.getAllSaleItems();
        const validSaleIds = new Set(branchSales.map(s => s.id));
        const avgPrice =
          services.length > 0
            ? services.reduce((acc, s) => acc + Number(s.price || 0), 0) / services.length
            : 0;
        let totalBookedRevenue = 0;
        let totalBookings = 0;

        const rows = services.map(srv => {
          const srvApts = branchAppointments.filter(
            a => a.serviceId === srv.id && a.status !== 'cancelled'
          );
          const posQty = allSaleItems
            .filter(it => it.type === 'service' && it.itemId === srv.id && validSaleIds.has(it.saleId || ''))
            .reduce((acc, it) => acc + Number(it.quantity || 1), 0);
          const aptRev = srvApts.reduce((acc, a) => acc + Number(a.price || srv.price || 0), 0);
          totalBookedRevenue += aptRev;
          totalBookings += srvApts.length;
          return [
            srv.codigo || srv.code || srv.id,
            srv.name || 'Servicio',
            srv.category || 'General',
            `${srv.duration || 30} min`,
            fmtMoney(srv.price || 0),
            String(srvApts.length),
            String(posQty),
            fmtMoney(aptRev),
          ];
        });

        return {
          id: 'servicios',
          title: 'Reporte del Módulo Servicios',
          subtitle: 'Rendimiento del catálogo, demanda en citas, ventas en caja y tarifas vigentes.',
          supportsDateFilter: true,
          kpis: [
            { label: 'Servicios Activos', value: String(services.length), helper: 'Catálogo disponible' },
            { label: 'Reservas Totales', value: String(totalBookings), helper: 'Citas no canceladas' },
            { label: 'Tarifa Promedio', value: fmtMoney(avgPrice), helper: 'Precio base catálogo' },
            { label: 'Facturación Agenda', value: fmtMoney(totalBookedRevenue), helper: 'Según citas válidas' },
          ],
          columns: ['Código', 'Servicio', 'Categoría', 'Duración', 'Tarifa', 'Citas', 'POS Cant.', 'Total Agenda'],
          numericColIndices: [3, 4, 5, 6, 7],
          rows,
          totalsRow: ['TOTALES', `${services.length} servicios`, '', '', '', String(totalBookings), '', fmtMoney(totalBookedRevenue)],
          chartTitle: 'Demanda de Citas por Servicio',
          chartValueLabel: 'Citas',
          chartData: services.map(srv => ({
            name: (srv.name || 'Servicio').slice(0, 16),
            valor: branchAppointments.filter(a => a.serviceId === srv.id && a.status !== 'cancelled').length,
          })),
        };
      }

      case 'barberos': {
        const barbersList = branchEmployees.filter(e => e.role === 'barber' || e.role === 'admin');
        let totalSalesTeam = 0;
        let totalCommissionsTeam = 0;

        const rows = barbersList.map(emp => {
          const empApts = branchAppointments.filter(a => a.employeeId === emp.id);
          const empCompleted = empApts.filter(a => a.status === 'completed').length;
          const empSales = branchSales.filter(
            s => s.employeeId === emp.id || s.cashierId === emp.id
          );
          const salesAmount = empSales.reduce((acc, s) => acc + (s.total || 0), 0);
          const commRate = emp.commissionRate ?? 0.35;
          const commAmount = empSales.reduce(
            (acc, s) => acc + (s.commissionPaid ?? (s.subtotal || 0) * commRate),
            0
          );
          totalSalesTeam += salesAmount;
          totalCommissionsTeam += commAmount;
          return [
            emp.fullName || 'Personal',
            emp.role === 'admin' ? 'Administrador' : 'Barbero',
            emp.active ? 'Activo' : 'Inactivo',
            `${Math.round(commRate * 100)}%`,
            `${empCompleted} / ${empApts.length}`,
            String(empSales.length),
            fmtMoney(salesAmount),
            fmtMoney(commAmount),
          ];
        });

        return {
          id: 'barberos',
          title: 'Reporte del Módulo Barberos',
          subtitle: 'Productividad individual, citas atendidas, ventas generadas y cálculo de comisiones.',
          supportsDateFilter: true,
          kpis: [
            { label: 'Personal Evaluado', value: String(barbersList.length), helper: `${barbersList.filter(b => b.active).length} activos` },
            { label: 'Citas Completadas', value: String(branchAppointments.filter(a => a.status === 'completed').length), helper: `De ${branchAppointments.length} citas` },
            { label: 'Ventas Generadas', value: fmtMoney(totalSalesTeam), helper: 'Atribuidas al equipo' },
            { label: 'Comisiones Totales', value: fmtMoney(totalCommissionsTeam), helper: 'Devengadas en período' },
          ],
          columns: ['Nombre', 'Rol', 'Estado', 'Comisión %', 'Citas (Comp/Tot)', 'Ventas POS', 'Monto Vendido', 'Comisión Est.'],
          numericColIndices: [3, 4, 5, 6, 7],
          rows,
          totalsRow: ['TOTALES', '', '', '', '', String(branchSales.length), fmtMoney(totalSalesTeam), fmtMoney(totalCommissionsTeam)],
          chartTitle: 'Monto Vendido por Barbero',
          chartValueLabel: currency,
          chartData: barbersList.map(emp => ({
            name: (emp.fullName || 'Barbero').split(' ')[0],
            valor: Number(
              branchSales
                .filter(s => s.employeeId === emp.id || s.cashierId === emp.id)
                .reduce((acc, s) => acc + (s.total || 0), 0)
                .toFixed(2)
            ),
          })),
        };
      }

      case 'clientes': {
        const registeredCount = clients.filter(c => c.isRegistered).length;
        let totalSpentAll = 0;

        const rows = clients.map(cli => {
          const cliApts = branchAppointments.filter(a => a.clientId === cli.id);
          const cliSales = branchSales.filter(s => s.clientId === cli.id);
          const spentPos = cliSales.reduce((acc, s) => acc + (s.total || 0), 0);
          const spentApts = cliApts
            .filter(a => a.status === 'completed')
            .reduce((acc, a) => acc + (a.price || 0), 0);
          const spentTotal = spentPos > 0 ? spentPos : spentApts;
          totalSpentAll += spentTotal;

          const allDates = [
            ...cliApts.map(a => a.date || ''),
            ...cliSales.map(s => (s.date || s.createdAt || '').slice(0, 10)),
          ]
            .filter(Boolean)
            .sort();
          const lastVisit = allDates.length > 0 ? allDates[allDates.length - 1] : 'Sin visitas';

          return [
            cli.fullName || 'Cliente',
            cli.phone || 'N/A',
            cli.email || 'N/A',
            cli.isRegistered ? 'Registrado' : 'Walk-In',
            String(cliApts.length),
            lastVisit,
            fmtMoney(spentTotal),
          ];
        });

        return {
          id: 'clientes',
          title: 'Reporte del Módulo Clientes',
          subtitle: 'Fidelización, frecuencia de citas, historial de visitas y consumo acumulado.',
          supportsDateFilter: true,
          kpis: [
            { label: 'Total Clientes', value: String(clients.length), helper: 'En base de datos' },
            { label: 'Clientes Frecuentes', value: String(registeredCount), helper: `${clients.length - registeredCount} walk-in` },
            { label: 'Citas Registradas', value: String(branchAppointments.length), helper: 'Asociadas a clientes' },
            { label: 'Consumo Acumulado', value: fmtMoney(totalSpentAll), helper: 'Facturación total' },
          ],
          columns: ['Cliente', 'Teléfono', 'Correo', 'Tipo', 'Nº Citas', 'Última Visita', 'Consumo Total'],
          numericColIndices: [4, 5, 6],
          rows,
          totalsRow: ['TOTALES', `${clients.length} clientes`, '', '', String(branchAppointments.length), '', fmtMoney(totalSpentAll)],
        };
      }

      case 'whatsapp': {
        let masterEnabled = true;
        let templates: Array<{ id: string; name: string; triggerLabel: string; enabled: boolean }> = [];
        try {
          const masterRaw = localStorage.getItem('wa_reminders_master');
          masterEnabled = masterRaw !== null ? JSON.parse(masterRaw) : true;
          const tplRaw = localStorage.getItem('wa_reminders_templates');
          if (tplRaw) {
            templates = JSON.parse(tplRaw);
          }
        } catch {
          masterEnabled = true;
        }
        const activeTemplatesCount = templates.length > 0 ? templates.filter(t => t.enabled).length : 3;
        const totalTemplatesCount = templates.length > 0 ? templates.length : 4;
        const todayStr = DateTimeHelper.getTodayStr();
        const upcomingApts = appointments.filter(
          a =>
            (!a.branchId || a.branchId === selectedBranchId) &&
            (a.date || '') >= todayStr &&
            a.status !== 'cancelled' &&
            a.status !== 'completed'
        );

        const rows = upcomingApts.map(apt => {
          const cli = clients.find(c => c.id === apt.clientId);
          const emp = employees.find(e => e.id === apt.employeeId);
          const srv = services.find(s => s.id === apt.serviceId);
          return [
            apt.date || '',
            apt.startTime || '',
            cli?.fullName || 'Cliente',
            cli?.phone || 'Sin teléfono',
            srv?.name || 'Servicio',
            emp?.fullName || 'Barbero',
            cli?.phone ? (masterEnabled ? 'Listo para envío' : 'Motor pausado') : 'Sin celular',
          ];
        });

        return {
          id: 'whatsapp',
          title: 'Reporte de Recordatorios WhatsApp',
          subtitle: 'Estado de automatización, plantillas habilitadas y citas elegibles para notificación.',
          supportsDateFilter: false,
          kpis: [
            { label: 'Estado del Motor', value: masterEnabled ? 'Activo' : 'Pausado', helper: 'Interruptor maestro' },
            { label: 'Plantillas Activas', value: `${activeTemplatesCount} / ${totalTemplatesCount}`, helper: 'Configuradas en sistema' },
            { label: 'Citas Elegibles', value: String(upcomingApts.length), helper: 'Próximas sin cancelar' },
            { label: 'Con Teléfono Válido', value: String(upcomingApts.filter(a => Boolean(clients.find(c => c.id === a.clientId)?.phone)).length), helper: 'Alcance WhatsApp' },
          ],
          columns: ['Fecha', 'Hora', 'Cliente', 'Teléfono', 'Servicio', 'Barbero', 'Estado Envío'],
          numericColIndices: [0, 1],
          rows,
        };
      }

      case 'parametrizacion': {
        const primaryBranch = branches[0];
        const branchName =
          companyInfo.branchName?.trim() || companyInfo.name || primaryBranch?.name || 'Sucursal Principal';
        const openingHours = companyInfo.openingHours || primaryBranch?.openingHours || {};

        const rows: string[][] = [
          ['Empresa / Marca', 'Nombre Institucional', companyInfo.name || 'N/A'],
          ['Empresa / Marca', 'Eslogan', companyInfo.slogan || 'N/A'],
          ['Empresa / Marca', 'NIT / RUC', companyInfo.nitRuc || 'N/A'],
          ['Sucursal Pública', 'Nombre de Sucursal', branchName],
          ['Sucursal Pública', 'Dirección', companyInfo.address || primaryBranch?.address || 'N/A'],
          ['Sucursal Pública', 'Teléfono Principal', companyInfo.phone || primaryBranch?.phone || 'N/A'],
          ['Sucursal Pública', 'Correo Electrónico', companyInfo.email || 'N/A'],
          ['Finanzas', 'Símbolo de Moneda', companyInfo.currencySymbol || 'Bs.'],
          ['Finanzas', 'Comisión Estándar Barberos', `${companyInfo.defaultCommission || 35}%`],
          ...Object.entries(openingHours).map(([day, cfg]) => {
            const val = cfg as { open: string; close: string; active: boolean };
            return [
              'Horario Atención',
              ReportsAdmin.DAY_LABELS[day] || day,
              val.active ? `${val.open} - ${val.close}` : 'Cerrado',
            ];
          }),
        ];

        return {
          id: 'parametrizacion',
          title: 'Reporte de Parametrización del Sistema',
          subtitle: 'Configuración institucional, parámetros fiscales, comisiones y horarios vigentes.',
          supportsDateFilter: false,
          kpis: [
            { label: 'Institución', value: companyInfo.name || 'Barbería', helper: `NIT: ${companyInfo.nitRuc || 'N/A'}` },
            { label: 'Sucursal Activa', value: branchName, helper: companyInfo.phone || 'Sin teléfono' },
            { label: 'Moneda Base', value: companyInfo.currencySymbol || 'Bs.', helper: 'Formato global' },
            { label: 'Comisión Estándar', value: `${companyInfo.defaultCommission || 35}%`, helper: 'Por defecto barberos' },
          ],
          columns: ['Sección', 'Parámetro', 'Valor Configurado'],
          numericColIndices: [],
          rows,
        };
      }

      case 'logs': {
        const filteredLogs = auditLogs.filter(log => this.isWithinDateRange(log.fechaHoraLocal || log.fechaHora));
        const rows = filteredLogs.map(log => [
          (log.fechaHoraLocal || log.fechaHora || '').replace('T', ' ').slice(0, 19),
          log.usuario || 'sistema',
          log.modulo || 'General',
          log.operacion || 'SYSTEM',
          log.tablaAfectada || '-',
          log.nivel || 'INFO',
          log.resumen || '',
        ]);

        return {
          id: 'logs',
          title: 'Reporte del Módulo Logs y Auditoría',
          subtitle: `Registros capturados en ${auditSummary?.logsDbName || 'db_barberia_logs'} mediante triggers y eventos.`,
          supportsDateFilter: true,
          kpis: [
            { label: 'Total Logs BD', value: String(auditSummary?.totalLogs ?? filteredLogs.length), helper: auditSummary?.logsDbName || 'db_barberia_logs' },
            { label: 'Eventos de Hoy', value: String(auditSummary?.todayLogs ?? 0), helper: 'Actividad diaria' },
            { label: 'Por Triggers SQL', value: String(auditSummary?.triggerLogs ?? 0), helper: `${auditSummary?.activeTriggersCount ?? 0} triggers activos` },
            { label: 'Alertas / Críticos', value: String(auditSummary?.criticalOrWarningLogs ?? 0), helper: 'WARNING y CRITICAL' },
          ],
          columns: ['Fecha / Hora', 'Usuario', 'Módulo', 'Operación', 'Tabla', 'Nivel', 'Resumen'],
          numericColIndices: [0],
          rows,
          chartTitle: 'Actividad Auditada por Módulo',
          chartValueLabel: 'Eventos',
          chartData: (auditSummary?.modulesBreakdown || []).slice(0, 8).map(item => ({
            name: item.modulo,
            valor: item.total,
          })),
        };
      }
    }
  }

  private getFilteredRows(report: ComputedModuleReport): string[][] {
    const query = this.state.searchQuery.trim().toLowerCase();
    if (!query) return report.rows;
    return report.rows.filter(row => row.some(cell => String(cell).toLowerCase().includes(query)));
  }

  private handleExportPdf = (report: ComputedModuleReport, filteredRows: string[][]): void => {
    const { companyInfo, selectedBranchId } = this.app;
    const branchName = this.getEffectiveBranchName();
    const todayStr = DateTimeHelper.getTodayStr();
    const fileName = `reporte_${report.id}_${todayStr}.pdf`;

    const generator = new ModuleSummaryPdfGenerator();
    generator.generate({
      moduleTitle: report.title,
      companyName: companyInfo.name || 'Barbería "Josué"',
      branchName,
      periodLabel: this.getPeriodLabel(report.supportsDateFilter),
      kpis: report.kpis.map(k => ({ label: k.label, value: k.value })),
      columns: report.columns,
      rows: filteredRows,
      totalsRow: this.state.searchQuery.trim() ? undefined : report.totalsRow,
      fileName,
    });

    auditService.recordPageEvent({
      tipoEvento: 'EXPORT',
      modulo: 'Reportes',
      sucursalId: selectedBranchId,
      resumen: `Exportación PDF de "${report.title}" (${filteredRows.length} filas).`,
      detalles: { moduleId: report.id, format: 'PDF', rowCount: filteredRows.length },
      nivel: 'INFO',
    });
  };

  private handleExportCsv = (report: ComputedModuleReport, filteredRows: string[][]): void => {
    const todayStr = DateTimeHelper.getTodayStr();
    const fileName = `reporte_${report.id}_${todayStr}.csv`;
    CsvReportExporter.download(
      fileName,
      report.columns,
      filteredRows,
      this.state.searchQuery.trim() ? undefined : report.totalsRow
    );

    auditService.recordPageEvent({
      tipoEvento: 'EXPORT',
      modulo: 'Reportes',
      sucursalId: this.app.selectedBranchId,
      resumen: `Exportación CSV de "${report.title}" (${filteredRows.length} filas).`,
      detalles: { moduleId: report.id, format: 'CSV', rowCount: filteredRows.length },
      nivel: 'INFO',
    });
  };

  public render(): React.ReactNode {
    if (!this.isStrictlyAdmin()) {
      return (
        <div className="max-w-lg mx-auto my-12 p-8 rounded-2xl bg-white dark:bg-[#0D1A2D] border border-slate-200 dark:border-[#1E3354] text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Acceso Restringido</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            La sección de Reportes por Módulo está disponible exclusivamente para el usuario Administrador.
          </p>
        </div>
      );
    }

    const { theme } = this.app;
    const { activeModule, dateFrom, dateTo, searchQuery, isLoadingAudit, auditError } = this.state;
    const isDark = theme === 'dark';
    const report = this.buildModuleReport(activeModule);
    const filteredRows = this.getFilteredRows(report);

    const barColor = isDark ? '#5994D9' : '#143D78';
    const axisColor = isDark ? '#94A3B8' : '#64748B';
    const gridColor = isDark ? '#1E3354' : '#E2E8F0';
    const tooltipBg = isDark ? '#0D1A2D' : '#FFFFFF';
    const tooltipBorder = isDark ? '#243D63' : '#E2E8F0';
    const tooltipText = isDark ? '#F8FAFC' : '#0F172A';

    return (
      <div className="space-y-6 animate-fadeIn pb-8">
        {/* ENCABEZADO Y ACCIONES PRINCIPALES */}
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <FileBarChart2 className="w-6 h-6 text-navy-800 dark:text-navy-300" />
              <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                Reportes por Módulo
              </h1>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Centro administrativo exclusivo · {this.getEffectiveBranchName()} · {this.getPeriodLabel(report.supportsDateFilter)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {activeModule === 'logs' && (
              <button
                type="button"
                onClick={() => void this.loadAuditSnapshot()}
                disabled={isLoadingAudit}
                className="px-3.5 py-2 rounded-lg text-xs font-bold border border-slate-200 dark:border-[#243D63] bg-white dark:bg-[#0D1A2D] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#12233B] transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingAudit ? 'animate-spin' : ''}`} />
                <span>Actualizar Logs</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => this.handleExportCsv(report, filteredRows)}
              className="px-3.5 py-2 rounded-lg text-xs font-bold border border-slate-200 dark:border-[#243D63] bg-white dark:bg-[#0D1A2D] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#12233B] transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Exportar CSV</span>
            </button>
            <button
              type="button"
              onClick={() => this.handleExportPdf(report, filteredRows)}
              className="px-4 py-2 rounded-lg text-xs font-bold bg-navy-800 hover:bg-navy-700 dark:bg-navy-600 dark:hover:bg-navy-500 text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer shadow-sm whitespace-nowrap shrink-0"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Descargar PDF</span>
            </button>
          </div>
        </div>

        {/* SELECTOR DE MÓDULOS */}
        <div className="bg-white dark:bg-[#0D1A2D] border border-slate-200 dark:border-[#1E3354] rounded-xl p-2 shadow-sm">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Módulos de reportes">
            {ReportsAdmin.MODULE_TABS.map(tab => {
              const Icon = tab.icon;
              const isActive = activeModule === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    this.setState({ activeModule: tab.id, searchQuery: '' });
                    if (tab.id === 'logs' && !this.state.auditSummary) {
                      void this.loadAuditSnapshot();
                    }
                  }}
                  className={`px-3 py-2 rounded-lg text-xs font-bold transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-navy-800 dark:bg-navy-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#12233B] hover:text-navy-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* BARRA DE FILTROS */}
        <div className="bg-white dark:bg-[#0D1A2D] border border-slate-200 dark:border-[#1E3354] rounded-xl p-4 shadow-sm flex flex-col md:flex-row gap-3 items-stretch md:items-end justify-between">
          <div className="flex-1 space-y-1">
            <label
              htmlFor="reports-search"
              className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block"
            >
              Buscar en {report.title}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="reports-search"
                type="text"
                value={searchQuery}
                onChange={e => this.setState({ searchQuery: e.target.value })}
                placeholder="Filtrar por nombre, código, cliente, método, estado..."
                className="w-full bg-slate-50 dark:bg-[#12233B] border border-slate-200 dark:border-[#243D63] rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-navy-700 dark:focus:border-navy-400"
              />
            </div>
          </div>

          {report.supportsDateFilter && (
            <div className="flex flex-wrap items-end gap-2.5">
              <div className="space-y-1">
                <label
                  htmlFor="reports-date-from"
                  className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block"
                >
                  Desde
                </label>
                <input
                  id="reports-date-from"
                  type="date"
                  value={dateFrom}
                  onChange={e => this.setState({ dateFrom: e.target.value })}
                  className="bg-slate-50 dark:bg-[#12233B] border border-slate-200 dark:border-[#243D63] rounded-lg px-3 py-2 text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-navy-700 dark:focus:border-navy-400"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="reports-date-to"
                  className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block"
                >
                  Hasta
                </label>
                <input
                  id="reports-date-to"
                  type="date"
                  value={dateTo}
                  onChange={e => this.setState({ dateTo: e.target.value })}
                  className="bg-slate-50 dark:bg-[#12233B] border border-slate-200 dark:border-[#243D63] rounded-lg px-3 py-2 text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-navy-700 dark:focus:border-navy-400"
                />
              </div>

              {(dateFrom || dateTo || searchQuery) && (
                <button
                  type="button"
                  onClick={() => this.setState({ dateFrom: '', dateTo: '', searchQuery: '' })}
                  className="px-3 py-2 rounded-lg text-xs font-bold border border-slate-200 dark:border-[#243D63] bg-slate-50 dark:bg-[#12233B] text-slate-600 dark:text-slate-300 hover:text-navy-900 dark:hover:text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Limpiar</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* AVISO DE ERROR EN LOGS SI APLICA */}
        {activeModule === 'logs' && auditError && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300 font-medium">
            {auditError}
          </div>
        )}

        {/* TARJETAS KPI DEL MÓDULO */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {report.kpis.map(kpi => (
            <div
              key={kpi.label}
              className="p-5 bg-white dark:bg-[#0D1A2D] border border-slate-200 dark:border-[#1E3354] rounded-xl shadow-sm"
            >
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                {kpi.label}
              </span>
              <span className="text-xl font-black text-slate-900 dark:text-white mt-1.5 block font-mono tabular-nums truncate">
                {kpi.value}
              </span>
              {kpi.helper && (
                <span className="text-[11px] text-slate-400 dark:text-slate-400 mt-1.5 block truncate">
                  {kpi.helper}
                </span>
              )}
            </div>
          ))}
        </div>

        {/* GRÁFICO COMPARATIVO DEL MÓDULO (SI APLICA) */}
        {report.chartData && report.chartData.length > 0 && (
          <div className="p-5 bg-white dark:bg-[#0D1A2D] border border-slate-200 dark:border-[#1E3354] rounded-xl shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">{report.chartTitle}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">{report.subtitle}</p>
              </div>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                Unidad: {report.chartValueLabel || 'Total'}
              </span>
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={report.chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="name" stroke={axisColor} fontSize={11} tickLine={false} />
                  <YAxis stroke={axisColor} fontSize={11} tickLine={false} />
                  <Tooltip
                    formatter={(value: any) => [
                      `${value} ${report.chartValueLabel || ''}`.trim(),
                      report.chartTitle || 'Valor',
                    ]}
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      border: `1px solid ${tooltipBorder}`,
                      borderRadius: '8px',
                      color: tooltipText,
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="valor" fill={barColor} radius={[4, 4, 0, 0]} maxBarSize={56} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* TABLA DETALLADA DEL REPORTE */}
        <div className="bg-white dark:bg-[#0D1A2D] border border-slate-200 dark:border-[#1E3354] rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1E3354] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">{report.title}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">{report.subtitle}</p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
              {filteredRows.length} registro(s)
            </span>
          </div>

          {filteredRows.length === 0 ? (
            <div className="p-10 text-center space-y-2.5">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                No hay registros para mostrar en este reporte
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Prueba ajustando el rango de fechas o limpiando el término de búsqueda.
              </p>
              {(dateFrom || dateTo || searchQuery) && (
                <button
                  type="button"
                  onClick={() => this.setState({ dateFrom: '', dateTo: '', searchQuery: '' })}
                  className="mt-2 px-4 py-2 rounded-lg text-xs font-bold bg-navy-800 dark:bg-navy-600 text-white hover:bg-navy-700 cursor-pointer"
                >
                  Restablecer filtros
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-[#12233B] border-b border-slate-200 dark:border-[#1E3354] text-slate-600 dark:text-slate-300">
                    {report.columns.map((col, idx) => {
                      const isNumeric = report.numericColIndices.includes(idx);
                      return (
                        <th
                          key={col}
                          className={`py-3 px-4 font-bold whitespace-nowrap ${isNumeric ? 'text-right' : 'text-left'}`}
                        >
                          {col}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
                  {filteredRows.map((row, rowIdx) => (
                    <tr
                      key={`row-${rowIdx}`}
                      className="hover:bg-slate-50/80 dark:hover:bg-[#12233B]/60 transition-colors"
                    >
                      {row.map((cell, cellIdx) => {
                        const isNumeric = report.numericColIndices.includes(cellIdx);
                        return (
                          <td
                            key={`cell-${rowIdx}-${cellIdx}`}
                            className={`py-2.5 px-4 text-slate-700 dark:text-slate-200 ${
                              isNumeric ? 'text-right font-mono tabular-nums whitespace-nowrap' : 'text-left'
                            }`}
                          >
                            {cell}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
                {report.totalsRow && !searchQuery.trim() && (
                  <tfoot>
                    <tr className="bg-slate-100/80 dark:bg-[#12233B] border-t border-slate-200 dark:border-[#243D63] font-bold text-slate-900 dark:text-white">
                      {report.totalsRow.map((cell, cellIdx) => {
                        const isNumeric = report.numericColIndices.includes(cellIdx);
                        return (
                          <td
                            key={`foot-${cellIdx}`}
                            className={`py-3 px-4 ${
                              isNumeric ? 'text-right font-mono tabular-nums whitespace-nowrap' : 'text-left'
                            }`}
                          >
                            {cell}
                          </td>
                        );
                      })}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }
}
