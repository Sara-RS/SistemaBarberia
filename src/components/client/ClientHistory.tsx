/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { BaseAppComponent } from '../../context/AppContext';
import { CurrencyFormatter, DateTimeHelper } from '../../utils/helpers';
import {
  Calendar,
  Clock,
  Scissors,
  AlertCircle,
  User,
  Search,
  Phone,
  Mail,
  RotateCcw,
  CheckCircle2,
} from 'lucide-react';

interface ClientHistoryState {
  filter: 'all' | 'upcoming' | 'past';
  searchName: string;
  searchPhone: string;
  searchEmail: string;
  hasSearched: boolean;
  matchedClientIds: string[];
  matchedClientLabel: string;
  formError: string;
  confirmCancelId: string | null;
}

export class ClientHistory extends BaseAppComponent<{}, ClientHistoryState> {
  constructor(props: {}) {
    super(props);
    this.state = {
      filter: 'all',
      searchName: '',
      searchPhone: '',
      searchEmail: '',
      hasSearched: false,
      matchedClientIds: [],
      matchedClientLabel: '',
      formError: '',
      confirmCancelId: null,
    };
  }

  private normalizePhone(value: string): string {
    return value.replace(/\D/g, '').trim();
  }

  private handleLookupSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    const { clients } = this.app;
    const cleanName = this.state.searchName.trim().toLowerCase();
    const cleanPhone = this.normalizePhone(this.state.searchPhone);
    const cleanEmail = this.state.searchEmail.trim().toLowerCase();

    if (!cleanPhone && !cleanEmail) {
      this.setState({
        formError: 'Ingresa tu teléfono celular o correo electrónico para consultar tus reservas.',
      });
      return;
    }

    const matches = clients.filter(client => {
      const clientPhone = this.normalizePhone(client.phone || '');
      const clientEmail = (client.email || '').trim().toLowerCase();
      const clientFullName = (client.fullName || '').trim().toLowerCase();

      const phoneOk = cleanPhone ? clientPhone === cleanPhone || clientPhone.endsWith(cleanPhone) : true;
      const emailOk = cleanEmail ? clientEmail === cleanEmail : true;
      const nameOk = cleanName ? clientFullName.includes(cleanName) : true;

      return phoneOk && emailOk && nameOk;
    });

    this.setState({
      hasSearched: true,
      matchedClientIds: matches.map(c => c.id),
      matchedClientLabel: matches[0]?.fullName || this.state.searchName.trim() || this.state.searchPhone.trim(),
      formError: '',
      confirmCancelId: null,
    });
  };

  private handleResetSearch = (): void => {
    this.setState({
      searchName: '',
      searchPhone: '',
      searchEmail: '',
      hasSearched: false,
      matchedClientIds: [],
      matchedClientLabel: '',
      formError: '',
      confirmCancelId: null,
      filter: 'all',
    });
  };

  private handleConfirmCancel = (id: string): void => {
    this.app.updateAptStatus(id, 'cancelled');
    this.setState({ confirmCancelId: null });
  };

  public render(): React.ReactNode {
    const { appointments, services, employees } = this.app;
    const {
      filter,
      searchName,
      searchPhone,
      searchEmail,
      hasSearched,
      matchedClientIds,
      matchedClientLabel,
      formError,
      confirmCancelId,
    } = this.state;

    const todayStr = DateTimeHelper.getTodayStr();

    const clientApts = hasSearched
      ? appointments
          .filter(a => matchedClientIds.includes(a.clientId))
          .sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`))
      : [];

    const filteredApts = clientApts.filter(apt => {
      const aptDate = apt.date || '';
      if (filter === 'upcoming') {
        return aptDate >= todayStr && apt.status !== 'cancelled' && apt.status !== 'completed';
      }
      if (filter === 'past') {
        return aptDate < todayStr || apt.status === 'completed' || apt.status === 'cancelled';
      }
      return true;
    });

    return (
      <div className="space-y-6 animate-fadeIn">
        {/* ENCABEZADO Y FILTROS */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">Mis Reservas</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Ingresa tus datos para consultar tus citas confirmadas, próximas visitas e historial de atención.
            </p>
          </div>

          {hasSearched && matchedClientIds.length > 0 && (
            <div className="flex bg-slate-100 dark:bg-[#0D1A2D] border border-slate-200 dark:border-[#1E3354] p-1 rounded-lg">
              <button
                type="button"
                onClick={() => this.setState({ filter: 'all' })}
                className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all cursor-pointer ${
                  filter === 'all'
                    ? 'bg-navy-800 dark:bg-navy-600 text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                Todas
              </button>
              <button
                type="button"
                onClick={() => this.setState({ filter: 'upcoming' })}
                className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all cursor-pointer ${
                  filter === 'upcoming'
                    ? 'bg-navy-800 dark:bg-navy-600 text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                Próximas
              </button>
              <button
                type="button"
                onClick={() => this.setState({ filter: 'past' })}
                className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all cursor-pointer ${
                  filter === 'past'
                    ? 'bg-navy-800 dark:bg-navy-600 text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                Historial
              </button>
            </div>
          )}
        </div>

        {/* FORMULARIO DE CONSULTA DE RESERVAS */}
        <form
          onSubmit={this.handleLookupSubmit}
          className="p-5 rounded-2xl bg-white dark:bg-[#0D1A2D] border border-slate-200 dark:border-[#1E3354] shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-[#1E3354]">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-navy-50 dark:bg-navy-900/70 border border-navy-200 dark:border-navy-700/60 flex items-center justify-center text-navy-800 dark:text-navy-200">
                <Search className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white leading-tight">
                  Consultar Mis Citas
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Busca con tu teléfono celular o correo electrónico registrado al reservar.
                </p>
              </div>
            </div>

            {hasSearched && (
              <button
                type="button"
                onClick={this.handleResetSearch}
                className="px-2.5 py-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-navy-800 dark:hover:text-white bg-slate-100 dark:bg-[#12233B] hover:bg-slate-200 dark:hover:bg-[#183052] rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Nueva consulta</span>
              </button>
            )}
          </div>

          {formError && (
            <div className="bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="space-y-1">
              <label
                htmlFor="lookup-phone"
                className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block"
              >
                Teléfono Celular
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="lookup-phone"
                  type="tel"
                  placeholder="Ej. 70545555"
                  value={searchPhone}
                  onChange={e => this.setState({ searchPhone: e.target.value, formError: '' })}
                  className="w-full bg-slate-50 dark:bg-[#12233B] border border-slate-200 dark:border-[#243D63] rounded-xl pl-9 pr-3 py-2.5 text-xs text-slate-900 dark:text-white font-mono placeholder-slate-400 placeholder:font-sans focus:outline-none focus:border-navy-600 dark:focus:border-navy-400 transition-all"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="lookup-email"
                className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block"
              >
                Correo Electrónico
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="lookup-email"
                  type="email"
                  placeholder="Ej. cliente@ejemplo.com"
                  value={searchEmail}
                  onChange={e => this.setState({ searchEmail: e.target.value, formError: '' })}
                  className="w-full bg-slate-50 dark:bg-[#12233B] border border-slate-200 dark:border-[#243D63] rounded-xl pl-9 pr-3 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-navy-600 dark:focus:border-navy-400 transition-all"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="lookup-name"
                className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block"
              >
                Nombre Completo (Opcional)
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="lookup-name"
                  type="text"
                  placeholder="Ej. Juan Pérez"
                  value={searchName}
                  onChange={e => this.setState({ searchName: e.target.value, formError: '' })}
                  className="w-full bg-slate-50 dark:bg-[#12233B] border border-slate-200 dark:border-[#243D63] rounded-xl pl-9 pr-3 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-navy-600 dark:focus:border-navy-400 transition-all"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-5 py-2.5 bg-navy-800 hover:bg-navy-700 dark:bg-navy-600 dark:hover:bg-navy-500 text-white rounded-xl font-bold text-xs inline-flex items-center gap-2 shadow-sm transition-all cursor-pointer active:scale-95"
            >
              <Search className="w-4 h-4" />
              <span>Obtener Mis Reservas</span>
            </button>
          </div>
        </form>

        {/* RESULTADOS DE BÚSQUEDA */}
        {!hasSearched ? (
          <div className="p-8 text-center rounded-2xl border border-dashed border-slate-200 dark:border-[#243D63] bg-white/60 dark:bg-[#0D1A2D]/60 max-w-xl mx-auto space-y-2.5">
            <Calendar className="w-9 h-9 text-navy-700 dark:text-navy-300 mx-auto opacity-80" />
            <h3 className="font-bold text-slate-800 dark:text-white text-sm">
              Ingresa tus datos para ver tus reservas
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Completa el formulario superior con tu número de teléfono o correo electrónico para visualizar tus citas.
            </p>
          </div>
        ) : matchedClientIds.length === 0 || filteredApts.length === 0 ? (
          <div className="p-8 text-center rounded-2xl border border-slate-200 dark:border-[#1E3354] bg-white dark:bg-[#0D1A2D] max-w-xl mx-auto space-y-3 shadow-sm">
            <AlertCircle className="w-10 h-10 text-navy-600 dark:text-navy-300 mx-auto" />
            <div>
              <h3 className="font-bold text-slate-800 dark:text-white">No se encontraron reservas</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {matchedClientIds.length === 0
                  ? 'No encontramos ningún cliente registrado con esos datos. Verifica tu teléfono o correo.'
                  : 'No hay citas registradas bajo el filtro seleccionado.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="px-4 py-2.5 rounded-xl bg-navy-50/80 dark:bg-navy-900/50 border border-navy-200 dark:border-navy-700/60 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-navy-900 dark:text-navy-100 font-semibold">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  Reservas de <strong className="font-extrabold">{matchedClientLabel}</strong>
                </span>
              </div>
              <span className="font-mono font-bold text-navy-800 dark:text-navy-200">
                {filteredApts.length} cita(s)
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {filteredApts.map(apt => {
                const service = services.find(s => s.id === apt.serviceId);
                const employee = employees.find(e => e.id === apt.employeeId);
                const isCancelled = apt.status === 'cancelled';
                const isCompleted = apt.status === 'completed';
                const isUpcoming = (apt.date || '') >= todayStr && !isCancelled && !isCompleted;

                return (
                  <div
                    key={apt.id}
                    className={`p-5 rounded-xl border flex flex-col justify-between transition-all ${
                      isCancelled
                        ? 'border-slate-200 dark:border-[#1E3354] bg-slate-50/70 dark:bg-[#0A1526] opacity-60'
                        : isCompleted
                        ? 'border-slate-200 dark:border-[#1E3354] bg-slate-50/70 dark:bg-[#0A1526]'
                        : 'border-navy-200 dark:border-[#243D63] hover:border-navy-400 dark:hover:border-navy-400 bg-white dark:bg-[#0D1A2D] shadow-sm'
                    }`}
                  >
                    <div className="space-y-3.5">
                      <div className="flex justify-between items-start">
                        <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider font-mono">
                          Cita #{apt.id.slice(0, 8)}
                        </span>
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded uppercase tracking-wider ${
                            isCancelled
                              ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60'
                              : isCompleted
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60'
                              : 'bg-navy-50 dark:bg-navy-900/70 text-navy-800 dark:text-navy-200 border border-navy-200 dark:border-navy-700/60'
                          }`}
                        >
                          {apt.status}
                        </span>
                      </div>

                      <div className="flex gap-3 items-start">
                        <div className="w-9 h-9 rounded-lg bg-navy-50 dark:bg-navy-900/70 border border-navy-200 dark:border-navy-700/60 flex items-center justify-center text-navy-700 dark:text-navy-300 shrink-0">
                          <Scissors className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="font-extrabold text-sm text-slate-800 dark:text-white block">
                            {service?.name || 'Servicio Barbería'}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1">
                            <User className="w-3.5 h-3.5 text-slate-400" />
                            Barbero:{' '}
                            <strong className="text-slate-700 dark:text-slate-200 font-semibold">
                              {employee?.fullName || 'Especialista'}
                            </strong>
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4 py-2 border-t border-b border-slate-100 dark:border-[#1E3354] text-xs">
                        <div>
                          <span className="text-[10px] text-slate-400 block">Fecha</span>
                          <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 mt-0.5">
                            <Calendar className="w-3.5 h-3.5 text-navy-700 dark:text-navy-300" />
                            {DateTimeHelper.formatLegible(apt.date || '')}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Horario</span>
                          <span className="font-bold text-navy-700 dark:text-navy-300 flex items-center gap-1.5 mt-0.5 font-mono">
                            <Clock className="w-3.5 h-3.5 text-navy-700 dark:text-navy-300" />
                            {apt.startTime} - {apt.endTime}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex justify-between items-center mt-4 gap-2">
                      <div>
                        <span className="text-[10px] text-slate-400 block">Importe estimado</span>
                        <span className="text-sm font-black text-slate-900 dark:text-white font-mono">
                          {CurrencyFormatter.format(apt.price || 0)}
                        </span>
                      </div>

                      {isUpcoming && (
                        confirmCancelId === apt.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => this.handleConfirmCancel(apt.id)}
                              className="px-2.5 py-1.5 text-[11px] bg-rose-600 hover:bg-rose-700 text-white rounded-lg transition-all font-bold cursor-pointer"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => this.setState({ confirmCancelId: null })}
                              className="px-2.5 py-1.5 text-[11px] bg-slate-100 dark:bg-[#12233B] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#183052] rounded-lg transition-all font-bold cursor-pointer"
                            >
                              Volver
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => this.setState({ confirmCancelId: apt.id })}
                            className="px-3 py-1.5 text-[11px] bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 rounded-lg transition-all font-bold cursor-pointer"
                          >
                            Cancelar cita
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }
}
