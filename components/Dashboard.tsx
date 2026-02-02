
import React, { useEffect, useState } from 'react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, 
  LineChart, Line, Cell, PieChart, Pie
} from 'recharts';
import { 
  Clock, Package, TrendingUp, AlertCircle, CheckCircle, 
  Calendar, RefreshCw, Sparkles
} from 'lucide-react';
import { Order, OrderPriority, OrderStatus } from '../types';
import { getOrderInsights } from '../services/gemini';

interface DashboardProps {
  orders: Order[];
}

const Dashboard: React.FC<DashboardProps> = ({ orders }) => {
  const [aiInsight, setAiInsight] = useState<string>("Analyzing production flows...");

  useEffect(() => {
    const fetchInsight = async () => {
      const insight = await getOrderInsights(orders);
      setAiInsight(insight);
    };
    fetchInsight();
  }, [orders]);

  const activeOrders = orders.filter(o => o.status !== OrderStatus.CLOSED);
  const delayedOrders = activeOrders.filter(o => o.isDelayed);
  const highPriority = activeOrders.filter(o => o.priority === 'High');
  const inProduction = activeOrders.filter(o => 
    [OrderStatus.RM_CHECK, OrderStatus.DYE_IN, OrderStatus.PROCESSING].includes(o.status)
  );

  const stats = [
    { label: 'Active Orders', value: activeOrders.length, icon: <Package />, color: 'blue' },
    { label: 'In Production', value: inProduction.length, icon: <RefreshCw />, color: 'indigo' },
    { label: 'Delayed', value: delayedOrders.length, icon: <AlertCircle />, color: 'red' },
    { label: 'Upcoming (7d)', value: orders.filter(o => {
      const diff = new Date(o.deliveryDate).getTime() - new Date().getTime();
      return diff > 0 && diff < (7 * 24 * 60 * 60 * 1000);
    }).length, icon: <Calendar />, color: 'amber' },
  ];

  const statusDistribution = Object.values(OrderStatus).map(status => ({
    name: status,
    value: orders.filter(o => o.status === status).length
  })).filter(s => s.value > 0);

  const priorityDistribution = (['High', 'Medium', 'Low'] as OrderPriority[]).map(p => ({
    name: p,
    value: activeOrders.filter(o => o.priority === p).length,
  })).filter(p => p.value > 0);

  const COLORS = ['#3b82f6', '#8b5cf6', '#ec4899', '#f97316', '#10b981', '#64748b'];
  const PRIORITY_COLORS: Record<string, string> = { High: '#ef4444', Medium: '#f59e0b', Low: '#10b981' };

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat, i) => (
          <div key={i} className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm flex items-center gap-4">
            <div className={`p-3 rounded-lg bg-${stat.color}-50 text-${stat.color}-600`}>
              {/* Fix: Cast icon element to React.ReactElement<any> to resolve type mismatch with 'size' prop during cloning */}
              {React.cloneElement(stat.icon as React.ReactElement<any>, { size: 24 })}
            </div>
            <div>
              <p className="text-sm text-gray-500 font-medium">{stat.label}</p>
              <p className="text-2xl font-bold text-gray-900">{stat.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* AI Insights Card */}
      <div className="bg-gradient-to-r from-blue-600 to-indigo-700 p-6 rounded-xl text-white shadow-lg overflow-hidden relative">
        <div className="absolute top-0 right-0 p-4 opacity-10">
          <Sparkles size={120} />
        </div>
        <div className="relative z-10">
          <div className="flex items-center gap-2 mb-2">
            <Sparkles size={20} className="text-blue-200" />
            <h3 className="text-lg font-semibold">Smart Assistant Insights</h3>
          </div>
          <p className="text-blue-50 leading-relaxed italic">
            "{aiInsight}"
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Production Status Chart */}
        <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
          <h3 className="text-lg font-semibold mb-6 flex items-center gap-2">
            <TrendingUp size={20} className="text-blue-500" />
            Order Distribution by Status
          </h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusDistribution}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" fontSize={12} tickMargin={10} />
                <YAxis fontSize={12} />
                <Tooltip 
                  cursor={{ fill: '#f3f4f6' }}
                  contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                />
                <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                  {statusDistribution.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Priority Mix */}
        <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
          <h3 className="text-lg font-semibold mb-6 flex items-center gap-2">
            <CheckCircle size={20} className="text-emerald-500" />
            Priority Mix (Active)
          </h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Tooltip
                  contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                />
                <Pie data={priorityDistribution} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2}>
                  {priorityDistribution.map((entry, idx) => (
                    <Cell key={`p-${idx}`} fill={PRIORITY_COLORS[entry.name] ?? COLORS[idx % COLORS.length]} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-3">
            {priorityDistribution.map(p => (
              <div key={p.name} className="bg-gray-50 border border-gray-100 rounded-xl p-3">
                <div className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{p.name}</div>
                <div className="text-xl font-black text-gray-900 mt-1">{p.value}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Delayed / High Priority Orders Table */}
        <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
          <h3 className="text-lg font-semibold mb-6 flex items-center gap-2 text-red-600">
            <Clock size={20} />
            Delayed / High Priority Orders
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="text-sm font-semibold text-gray-500 border-b border-gray-100">
                  <th className="pb-3">Order No</th>
                  <th className="pb-3">Delivery</th>
                  <th className="pb-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {activeOrders
                  .filter(o => o.isDelayed || o.priority === 'High')
                  .slice(0, 5)
                  .map(order => (
                  <tr key={order.id} className="text-sm hover:bg-gray-50 transition-colors">
                    <td className="py-4 font-medium text-gray-900">{order.orderNo}</td>
                    <td className="py-4 text-red-600 font-medium">{new Date(order.deliveryDate).toLocaleDateString()}</td>
                    <td className="py-4">
                      <span className="px-2 py-1 rounded-full text-xs font-medium bg-red-100 text-red-700">
                        {order.status}
                      </span>
                    </td>
                  </tr>
                ))}
                {activeOrders.filter(o => o.isDelayed || o.priority === 'High').length === 0 && (
                  <tr>
                    <td colSpan={3} className="py-12 text-center text-gray-400 italic">No delayed orders found. Good job!</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
