
import React, { useMemo, useState, useEffect, useRef } from 'react';
import { ProductionLog, User, UserRole, Order, OrderStatus } from './types';
import Layout from './components/Layout';
import Dashboard from './components/Dashboard';
import Orders from './components/Orders';
import Production from './components/Production';
import Invoices from './components/Invoices';
import Media from './components/Media';
import { INITIAL_ORDERS } from './constants';
import { LogIn, Lock, Factory } from 'lucide-react';
import { useToast } from './components/ToastProvider';

const App: React.FC = () => {
  const toast = useToast();
  const [user, setUser] = useState<User | null>(null);
  const [activeModule, setActiveModule] = useState('dashboard');
  const [orders, setOrders] = useState<Order[]>([]);
  const ordersRef = useRef<Order[]>([]);
  const [loginForm, setLoginForm] = useState({ username: '', password: '' });
  const [error, setError] = useState('');

  useEffect(() => {
    const savedUser = localStorage.getItem('latifi_erp_user');
    if (savedUser) {
      try {
        setUser(JSON.parse(savedUser));
      } catch {
        localStorage.removeItem('latifi_erp_user');
      }
    }

    const savedModule = localStorage.getItem('latifi_erp_active_module');
    if (savedModule) setActiveModule(savedModule);

    const savedOrders = localStorage.getItem('latifi_erp_orders');
    if (savedOrders) {
      try {
        const parsed = JSON.parse(savedOrders);
        setOrders(Array.isArray(parsed) ? parsed : []);
      } catch {
        setOrders([]);
      }
    } else {
      setOrders(INITIAL_ORDERS);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('latifi_erp_orders', JSON.stringify(orders));
  }, [orders]);

  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  const derivedOrders = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startMs = startOfToday.getTime();

    return orders.map(o => {
      const deliveryMs = new Date(o.deliveryDate).getTime();
      const isDelayed = Number.isFinite(deliveryMs) && deliveryMs < startMs && o.status !== OrderStatus.CLOSED;
      return {
        ...o,
        priority: (o as any).priority ?? 'Medium',
        attachments: Array.isArray((o as any).attachments) ? (o as any).attachments : [],
        statusHistory: Array.isArray((o as any).statusHistory) ? (o as any).statusHistory : [],
        isDelayed,
      } as Order;
    });
  }, [orders]);

  useEffect(() => {
    if (user) localStorage.setItem('latifi_erp_user', JSON.stringify(user));
    else localStorage.removeItem('latifi_erp_user');
  }, [user]);

  useEffect(() => {
    localStorage.setItem('latifi_erp_active_module', activeModule);
  }, [activeModule]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    // Simple demo auth
    const roles: Record<string, UserRole> = {
      'admin': UserRole.ADMIN,
      'manager': UserRole.MANAGER,
      'staff': UserRole.STAFF,
      'viewer': UserRole.VIEWER
    };

    if (roles[loginForm.username.toLowerCase()]) {
      setUser({
        id: '1',
        username: loginForm.username,
        role: roles[loginForm.username.toLowerCase()],
        email: `${loginForm.username}@latifi.com`
      });
      setError('');
    } else {
      setError('Invalid username. Use admin, manager, staff, or viewer.');
    }
  };

  // Use functional update so batch inserts (e.g. importing many line-items) don't overwrite each other.
  const addOrder = (order: Order) => {
    const now = new Date().toISOString();
    const history: ProductionLog[] = Array.isArray((order as any).statusHistory) ? (order as any).statusHistory : [];
    const normalized: Order = {
      ...order,
      priority: (order as any).priority ?? 'Medium',
      attachments: Array.isArray((order as any).attachments) ? (order as any).attachments : [],
      statusHistory: history.length
        ? history
        : [{
            orderId: order.id,
            timestamp: now,
            status: order.status,
            user: user?.username ?? 'system',
            remarks: 'Order created',
          }],
    };
    setOrders(prev => [normalized, ...prev]);
  };
  
  const updateOrder = (updatedOrder: Order) => {
    setOrders(prev => prev.map(o => o.id === updatedOrder.id ? updatedOrder : o));
    toast.success('Order updated', `${updatedOrder.orderNo}`);
  };

  const deleteOrder = (id: string) => {
    if (confirm('Are you sure you want to delete this order?')) {
      const toDelete = ordersRef.current.find(o => o.id === id);
      setOrders(prev => prev.filter(o => o.id !== id));
      toast.info('Order deleted', toDelete?.orderNo ?? 'Removed');
    }
  };

  const updateStatus = (orderId: string, newStatus: OrderStatus) => {
    const o = ordersRef.current.find(x => x.id === orderId);
    setOrders(prev => prev.map(x => {
      if (x.id !== orderId) return x;
      const now = new Date().toISOString();
      const history: ProductionLog[] = Array.isArray((x as any).statusHistory) ? (x as any).statusHistory : [];
      const entry: ProductionLog = {
        orderId,
        timestamp: now,
        status: newStatus,
        user: user?.username ?? 'system',
        remarks: `Moved to ${newStatus}`,
      };
      return { ...x, status: newStatus, statusHistory: [...history, entry] };
    }));
    toast.info('Status updated', `${o?.orderNo ?? 'Order'} → ${newStatus}`);
  };

  const updateDueDate = (orderId: string, deliveryDate: string) => {
    const o = ordersRef.current.find(x => x.id === orderId);
    setOrders(prev => prev.map(x => (x.id === orderId ? { ...x, deliveryDate } : x)));
    toast.info('Due date updated', `${o?.orderNo ?? 'Order'} → ${deliveryDate}`);
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white p-8 rounded-2xl shadow-2xl w-full max-w-md animate-in fade-in slide-in-from-bottom-8 duration-500">
          <div className="flex justify-center mb-8">
            <div className="bg-blue-600 p-4 rounded-2xl shadow-lg rotate-3">
              <Factory className="text-white" size={40} />
            </div>
          </div>
          <h1 className="text-3xl font-black text-center text-slate-900 mb-2">Latifi ERP <span className="text-blue-600">V2</span></h1>
          <p className="text-center text-slate-500 mb-8 font-medium">Production Management Suite</p>
          
          <form onSubmit={handleLogin} className="space-y-6">
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-400 uppercase tracking-widest px-1">Username</label>
              <div className="relative">
                <LogIn className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <input
                  type="text"
                  placeholder="admin / manager / staff / viewer"
                  className="w-full pl-10 pr-4 py-3 border border-slate-200 rounded-xl focus:ring-4 focus:ring-blue-100 focus:border-blue-500 outline-none transition-all"
                  value={loginForm.username}
                  onChange={e => setLoginForm({ ...loginForm, username: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-400 uppercase tracking-widest px-1">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <input
                  type="password"
                  placeholder="••••••••"
                  className="w-full pl-10 pr-4 py-3 border border-slate-200 rounded-xl focus:ring-4 focus:ring-blue-100 focus:border-blue-500 outline-none transition-all"
                  value={loginForm.password}
                  onChange={e => setLoginForm({ ...loginForm, password: e.target.value })}
                />
              </div>
            </div>
            {error && <p className="text-red-500 text-sm font-bold text-center bg-red-50 p-2 rounded-lg">{error}</p>}
            <button className="w-full bg-slate-900 text-white font-black py-4 rounded-xl shadow-xl hover:bg-slate-800 active:scale-[0.98] transition-all tracking-wide">
              SIGN IN
            </button>
          </form>
          <div className="mt-8 text-center">
            <p className="text-xs text-slate-400">© 2024 Latifi Textiles. High-Performance ERP.</p>
          </div>
        </div>
      </div>
    );
  }

  const renderModule = () => {
    switch (activeModule) {
      case 'dashboard': return <Dashboard orders={derivedOrders} />;
      case 'orders': return <Orders orders={derivedOrders} onAddOrder={addOrder} onUpdateOrder={updateOrder} onDeleteOrder={deleteOrder} />;
      case 'production': return <Production orders={derivedOrders} onUpdateStatus={updateStatus} onUpdateDueDate={updateDueDate} />;
      case 'invoices': return <Invoices />;
      case 'media': return <Media />;
      case 'closed': return (
        <div className="space-y-6">
          <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-gray-50 text-gray-500 text-sm font-semibold border-b border-gray-100">
                  <tr>
                    <th className="px-6 py-4">Order No</th>
                    <th className="px-6 py-4">Product</th>
                    <th className="px-6 py-4">Qty</th>
                    <th className="px-6 py-4">Closure Date</th>
                    <th className="px-6 py-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {derivedOrders.filter(o => o.status === OrderStatus.CLOSED).map(order => (
                    <tr key={order.id} className="hover:bg-gray-50 transition-colors opacity-75">
                      <td className="px-6 py-4 font-bold">{order.orderNo}</td>
                      <td className="px-6 py-4">{order.shade}</td>
                      <td className="px-6 py-4 font-medium">{order.quantity} {order.unit}</td>
                      <td className="px-6 py-4">{new Date().toLocaleDateString()}</td>
                      <td className="px-6 py-4"><span className="px-2 py-1 bg-gray-100 text-gray-600 text-xs font-bold rounded uppercase tracking-wider">{order.status}</span></td>
                    </tr>
                  ))}
                  {derivedOrders.filter(o => o.status === OrderStatus.CLOSED).length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-6 py-12 text-center text-gray-400">No closed orders in history.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      );
      case 'masters': return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
           {['Customers', 'Products', 'Vendors', 'Units'].map(cat => (
             <div key={cat} className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
               <div className="flex justify-between items-center mb-4">
                 <h3 className="font-bold text-gray-800">{cat}</h3>
                 <button className="text-blue-600 font-bold text-xs uppercase hover:underline">+ Add New</button>
               </div>
               <div className="space-y-2">
                 <div className="p-3 bg-gray-50 rounded-lg text-sm text-gray-600">Sample Item 1</div>
                 <div className="p-3 bg-gray-50 rounded-lg text-sm text-gray-600">Sample Item 2</div>
               </div>
             </div>
           ))}
        </div>
      );
      default: return <Dashboard orders={orders} />;
    }
  };

  return (
    <Layout 
      user={user} 
      onLogout={() => {
        localStorage.removeItem('latifi_erp_user');
        localStorage.removeItem('latifi_erp_active_module');
        setUser(null);
      }} 
      activeModule={activeModule} 
      setActiveModule={setActiveModule}
    >
      {renderModule()}
    </Layout>
  );
};

export default App;
