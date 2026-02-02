
import React, { useMemo, useState } from 'react';
import { ChevronRight, Check, History, AlertTriangle, Users } from 'lucide-react';
import { Customer, Order, OrderStatus } from '../types';
import { STATUS_COLORS } from '../constants';

interface ProductionProps {
  orders: Order[];
  onUpdateStatus: (orderId: string, newStatus: OrderStatus) => void;
  onUpdateDueDate: (orderId: string, deliveryDate: string) => void;
}

const Production: React.FC<ProductionProps> = ({ orders, onUpdateStatus, onUpdateDueDate }) => {
  const activeOrders = orders.filter(o => o.status !== OrderStatus.CLOSED);
  const [expandedClients, setExpandedClients] = useState<Record<string, boolean>>({});

  const customers = useMemo<Customer[]>(() => {
    const saved = localStorage.getItem('latifi_erp_customers');
    if (!saved) return [];
    try {
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, []);

  const workflowSteps = [
    OrderStatus.NEW,
    OrderStatus.RM_CHECK,
    OrderStatus.DYE_OUT,
    OrderStatus.DYE_IN,
    OrderStatus.PROCESSING,
    OrderStatus.PACKAGING,
    OrderStatus.DISPATCH,
    OrderStatus.CLOSED
  ];

  const getStepIndex = (status: OrderStatus) => workflowSteps.indexOf(status);

  const STATUS_BAR: Record<OrderStatus, string> = {
    [OrderStatus.NEW]: 'bg-blue-500',
    [OrderStatus.RM_CHECK]: 'bg-yellow-500',
    [OrderStatus.DYE_OUT]: 'bg-purple-500',
    [OrderStatus.DYE_IN]: 'bg-indigo-500',
    [OrderStatus.PROCESSING]: 'bg-orange-500',
    [OrderStatus.PACKAGING]: 'bg-teal-500',
    [OrderStatus.DISPATCH]: 'bg-green-500',
    [OrderStatus.CLOSED]: 'bg-gray-500',
  };

  const stageOrder: OrderStatus[] = [
    OrderStatus.NEW,
    OrderStatus.RM_CHECK,
    OrderStatus.DYE_OUT,
    OrderStatus.DYE_IN,
    OrderStatus.PROCESSING,
    OrderStatus.PACKAGING,
    OrderStatus.DISPATCH,
  ];

  type ClientGroup = {
    customerId: string;
    customerName: string;
    orders: Order[];
    totalsByUnit: Record<string, number>;
    processedByUnit: Record<string, number>; // status != NEW
    remainingByUnit: Record<string, number>; // status == NEW
    statusCounts: Record<OrderStatus, number>;
    totalOrders: number;
    newCount: number;
    processedCount: number; // not NEW and not CLOSED
    delayedCount: number;
  };

  const clientGroups = useMemo<ClientGroup[]>(() => {
    const map = new Map<string, ClientGroup>();
    activeOrders.forEach(o => {
      const customerName = customers.find(c => c.id === o.customerId)?.name ?? 'Unknown';
      const existing = map.get(o.customerId);
      const init: ClientGroup = existing ?? {
        customerId: o.customerId,
        customerName,
        orders: [],
        totalsByUnit: {},
        processedByUnit: {},
        remainingByUnit: {},
        statusCounts: {
          [OrderStatus.NEW]: 0,
          [OrderStatus.RM_CHECK]: 0,
          [OrderStatus.DYE_OUT]: 0,
          [OrderStatus.DYE_IN]: 0,
          [OrderStatus.PROCESSING]: 0,
          [OrderStatus.PACKAGING]: 0,
          [OrderStatus.DISPATCH]: 0,
          [OrderStatus.CLOSED]: 0,
        },
        totalOrders: 0,
        newCount: 0,
        processedCount: 0,
        delayedCount: 0,
      };

      init.orders.push(o);
      init.totalOrders += 1;
      init.statusCounts[o.status] = (init.statusCounts[o.status] ?? 0) + 1;
      if (o.status === OrderStatus.NEW) init.newCount += 1;
      if (o.status !== OrderStatus.NEW && o.status !== OrderStatus.CLOSED) init.processedCount += 1;
      if (o.isDelayed) init.delayedCount += 1;

      const unit = (o.unit || '').trim() || 'Qty';
      const qty = Number(o.quantity || 0);
      const q = Number.isFinite(qty) ? qty : 0;
      init.totalsByUnit[unit] = (init.totalsByUnit[unit] ?? 0) + q;
      if (o.status === OrderStatus.NEW) init.remainingByUnit[unit] = (init.remainingByUnit[unit] ?? 0) + q;
      else init.processedByUnit[unit] = (init.processedByUnit[unit] ?? 0) + q;

      map.set(o.customerId, init);
    });

    // Newest-first feel: groups with more NEW first, then delayed, then name.
    return Array.from(map.values()).sort((a, b) => {
      if (b.newCount !== a.newCount) return b.newCount - a.newCount;
      if (b.delayedCount !== a.delayedCount) return b.delayedCount - a.delayedCount;
      return a.customerName.localeCompare(b.customerName);
    });
  }, [activeOrders, customers]);

  const toggleClient = (customerId: string) => {
    setExpandedClients(prev => ({ ...prev, [customerId]: !prev[customerId] }));
  };

  const dueLabel = (deliveryDate: string) => {
    const d = new Date(deliveryDate);
    if (!Number.isFinite(d.getTime())) return { text: deliveryDate || '—', color: 'text-gray-500' };
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diffDays = Math.ceil((d.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
    if (diffDays < 0) return { text: `Overdue by ${Math.abs(diffDays)} day(s)`, color: 'text-red-600' };
    if (diffDays === 0) return { text: 'Due today', color: 'text-amber-700' };
    return { text: `Due in ${diffDays} day(s)`, color: 'text-emerald-700' };
  };

  const fmtTime = (iso: string) => {
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return iso;
    return d.toLocaleString();
  };

  const fmtTimeShort = (iso: string) => {
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return '';
    // Example: "02 Feb, 14:35"
    const day = String(d.getDate()).padStart(2, '0');
    const mon = d.toLocaleString(undefined, { month: 'short' });
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${day} ${mon}, ${hh}:${mm}`;
  };

  const getStepStamp = (order: Order, status: OrderStatus) => {
    const history = order.statusHistory ?? [];
    // Find the last time we moved INTO this status
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].status === status) return fmtTimeShort(history[i].timestamp);
    }
    return '';
  };

  return (
    <div className="space-y-6">
      <div className="bg-amber-50 border-l-4 border-amber-400 p-4 rounded-r-xl">
        <div className="flex items-center gap-3">
          <AlertTriangle className="text-amber-600" size={24} />
          <p className="text-sm text-amber-800 font-bold">
            Tap on status chips to advance to the next stage in the production cycle.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6">
        {clientGroups.map(group => {
          const total = group.totalOrders || 1;
          const qtySummary = Object.entries(group.totalsByUnit)
            .map(([unit, qty]) => `${qty} ${unit}`)
            .join(' + ');
          const processedSummary = Object.entries(group.processedByUnit)
            .filter(([, qty]) => qty > 0)
            .map(([unit, qty]) => `${qty} ${unit}`)
            .join(' + ');
          const remainingSummary = Object.entries(group.remainingByUnit)
            .filter(([, qty]) => qty > 0)
            .map(([unit, qty]) => `${qty} ${unit}`)
            .join(' + ');

          const hasNew = group.newCount > 0;
          const isExpanded = !!expandedClients[group.customerId];
          const rowAccent = hasNew ? 'border-l-4 border-blue-500' : 'border-l-4 border-transparent';

          return (
            <div key={group.customerId} className={`bg-white border border-gray-100 rounded-2xl overflow-hidden shadow-sm ${rowAccent}`}>
              <button
                type="button"
                onClick={() => toggleClient(group.customerId)}
                className="w-full text-left p-6 hover:bg-gray-50 transition-colors"
              >
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-gray-100 flex items-center justify-center text-gray-600">
                        <Users size={18} />
                      </div>
                      <div className="min-w-0">
                        <div className="font-black text-gray-900 text-lg truncate">{group.customerName}</div>
                        <div className="text-xs text-gray-500 font-bold uppercase tracking-tight">
                          {group.totalOrders} order(s)
                          {hasNew ? <span className="ml-2 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-100 text-[10px] font-black tracking-widest uppercase">NEW {group.newCount}</span> : null}
                          {group.delayedCount ? <span className="ml-2 px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-100 text-[10px] font-black tracking-widest uppercase">DELAYED {group.delayedCount}</span> : null}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full lg:w-auto">
                    <div>
                      <div className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Totals</div>
                      <div className="text-sm font-black text-gray-900 mt-1">{qtySummary || '—'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Processed Qty</div>
                      <div className="text-sm font-black text-gray-900 mt-1">{processedSummary || '0'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Remaining Qty</div>
                      <div className="text-sm font-black text-gray-900 mt-1">{remainingSummary || '0'}</div>
                    </div>
                  </div>
                </div>

                <div className="mt-5">
                  <div className="h-2 rounded-full bg-gray-100 overflow-hidden flex">
                    {stageOrder.map(st => {
                      const cnt = group.statusCounts[st] ?? 0;
                      if (!cnt) return null;
                      const w = Math.max(2, Math.round((cnt / total) * 100));
                      return <div key={st} className={`${STATUS_BAR[st]} h-2`} style={{ width: `${w}%` }} />;
                    })}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {stageOrder.filter(s => (group.statusCounts[s] ?? 0) > 0).slice(0, 4).map(s => (
                      <span key={s} className={`px-2 py-1 rounded-full text-[10px] font-black uppercase border tracking-widest ${STATUS_COLORS[s]}`}>
                        {s.split(' ').pop()} {group.statusCounts[s]}
                      </span>
                    ))}
                    {stageOrder.filter(s => (group.statusCounts[s] ?? 0) > 0).length > 4 && (
                      <span className="px-2 py-1 rounded-full text-[10px] font-black uppercase border tracking-widest bg-gray-50 text-gray-600 border-gray-100">
                        +{stageOrder.filter(s => (group.statusCounts[s] ?? 0) > 0).length - 4} more
                      </span>
                    )}
                    <span className="ml-auto text-xs font-black text-blue-600">{isExpanded ? 'Collapse' : 'Expand'}</span>
                  </div>
                </div>
              </button>

              {isExpanded && (
                <div className="p-6 pt-0 space-y-6">
                  {group.orders.map(order => (
                    <div key={order.id} className="bg-white border border-gray-100 rounded-2xl overflow-hidden shadow-sm hover:shadow-lg transition-all border-b-4 border-b-gray-200">
                      <div className="p-6">
                        {/* Header: ID, Shade, Qty */}
                        <div className="flex justify-between items-start mb-6">
                          <div className="min-w-0">
                            <div className="flex items-center gap-3 mb-1">
                              <h3 className="font-black text-gray-900 text-xl tracking-tight uppercase">{order.orderNo}</h3>
                              {order.isDelayed && (
                                <span className="bg-red-50 text-red-600 text-[10px] px-2 py-0.5 rounded-full font-black border border-red-100 tracking-widest animate-pulse">
                                  DELAYED
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                              <span className="text-gray-400 font-bold uppercase tracking-tighter">
                                Shade: <span className="text-gray-700 font-black ml-1">{order.shade}</span>
                              </span>
                              <span className="text-gray-400 font-bold uppercase tracking-tighter">
                                Qty: <span className="text-gray-700 font-black ml-1">{order.quantity} {order.unit}</span>
                              </span>
                              <span className="text-gray-400 font-bold uppercase tracking-tighter">
                                Due:
                                <input
                                  type="date"
                                  className="ml-2 px-2 py-1 rounded-lg border border-gray-200 bg-white text-gray-900 font-black text-xs"
                                  value={order.deliveryDate}
                                  onChange={(e) => onUpdateDueDate(order.id, e.target.value)}
                                />
                              </span>
                              <span className={`font-black uppercase tracking-tighter ${dueLabel(order.deliveryDate).color}`}>
                                {dueLabel(order.deliveryDate).text}
                              </span>
                            </div>
                            <div className="mt-3 flex flex-wrap gap-3 items-center">
                              <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                                Last moved:
                                <span className="text-gray-700 ml-2">
                                  {order.statusHistory?.length ? fmtTime(order.statusHistory[order.statusHistory.length - 1].timestamp) : '—'}
                                </span>
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Progress Tracker (Stepper) */}
                        <div className="relative mb-10 overflow-x-auto pb-4">
                          <div className="flex items-center justify-between min-w-[600px] px-2">
                            {workflowSteps.slice(1, -1).map((step, idx) => {
                              const currentIdx = getStepIndex(order.status);
                              const stepIdx = idx + 1;
                              const isDone = stepIdx < currentIdx;
                              const isCurrent = stepIdx === currentIdx;
                              const stamp = getStepStamp(order, step);

                              return (
                                <React.Fragment key={step}>
                                  <div className="flex flex-col items-center gap-3 relative z-10">
                                    <button
                                      onClick={() => onUpdateStatus(order.id, step)}
                                      disabled={stepIdx > currentIdx + 1}
                                      className={`
                                        w-10 h-10 rounded-full flex items-center justify-center transition-all duration-300 font-black
                                        ${isDone ? 'bg-emerald-500 text-white shadow-md' : 
                                          isCurrent ? 'bg-blue-600 text-white scale-125 ring-8 ring-blue-50 shadow-xl z-20' : 
                                          'bg-gray-100 text-gray-400 border-2 border-white'}
                                        ${stepIdx === currentIdx + 1 ? 'hover:bg-blue-500 hover:text-white cursor-pointer hover:scale-110' : 'cursor-default'}
                                      `}
                                    >
                                      {isDone ? <Check size={20} strokeWidth={4} /> : <span className="text-sm">{idx + 1}</span>}
                                    </button>
                                    <div className="flex flex-col items-center">
                                      <span className={`text-[10px] font-black uppercase tracking-widest text-center ${isCurrent ? 'text-blue-600' : 'text-gray-400'}`}>
                                        {step.split(' ').pop()}
                                      </span>
                                      {stamp && (
                                        <span className={`text-[9px] font-black tracking-wide mt-1 ${isDone || isCurrent ? 'text-gray-500' : 'text-gray-300'}`}>
                                          {stamp}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  {idx < workflowSteps.slice(1, -1).length - 1 && (
                                    <div className={`flex-1 h-1 mx-2 rounded-full transition-colors duration-500 ${isDone ? 'bg-emerald-500' : 'bg-gray-100'}`} />
                                  )}
                                </React.Fragment>
                              );
                            })}
                          </div>
                        </div>

                        {/* Footer Actions */}
                        <div className="flex items-center justify-between border-t border-gray-50 pt-6">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-black text-gray-300 uppercase tracking-widest">Current</span>
                            <span className="text-sm font-black text-blue-600 uppercase bg-blue-50 px-3 py-1 rounded-lg">
                              {order.status}
                            </span>
                          </div>
                          
                          <div className="flex items-center gap-3">
                            <button 
                              onClick={() => {
                                const prevStatus = workflowSteps[getStepIndex(order.status) - 1];
                                if (prevStatus && prevStatus !== OrderStatus.NEW) onUpdateStatus(order.id, prevStatus);
                              }}
                              disabled={getStepIndex(order.status) <= 1}
                              className="flex items-center gap-2 bg-white text-gray-700 px-5 py-2.5 rounded-xl text-sm font-black border-2 border-gray-100 hover:border-gray-300 transition-all disabled:opacity-30"
                            >
                              Back
                            </button>
                            <button 
                              onClick={() => {
                                const nextStatus = workflowSteps[getStepIndex(order.status) + 1];
                                if (nextStatus) onUpdateStatus(order.id, nextStatus);
                              }}
                              className="flex items-center gap-3 bg-slate-900 text-white px-6 py-2.5 rounded-xl text-sm font-black hover:bg-black transition-all shadow-xl active:scale-95 group"
                            >
                              Next Stage
                              <ChevronRight size={18} className="group-hover:translate-x-1 transition-transform" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}

        {clientGroups.length === 0 && (
          <div className="text-center py-24 bg-white border border-dashed border-gray-200 rounded-2xl">
            <History size={64} className="mx-auto text-gray-200 mb-6" />
            <h3 className="text-xl font-black text-gray-500 uppercase tracking-widest">No active production</h3>
            <p className="text-sm text-gray-400 font-bold mt-2 italic">Waiting for new orders to initiate...</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default Production;
