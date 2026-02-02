
import React from 'react';
import { 
  LayoutDashboard, 
  ShoppingCart, 
  Factory, 
  CheckCircle2, 
  Settings, 
  Users,
  Archive,
  BarChart3,
  FileText,
  Image as ImageIcon
} from 'lucide-react';
import { UserRole, OrderStatus } from './types';

export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard size={20} />, roles: [UserRole.ADMIN, UserRole.MANAGER, UserRole.VIEWER] },
  { id: 'orders', label: 'Order Entry', icon: <ShoppingCart size={20} />, roles: [UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF] },
  { id: 'production', label: 'Production', icon: <Factory size={20} />, roles: [UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF] },
  { id: 'invoices', label: 'Invoices', icon: <FileText size={20} />, roles: [UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF, UserRole.VIEWER] },
  { id: 'media', label: 'Media', icon: <ImageIcon size={20} />, roles: [UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF] },
  { id: 'closed', label: 'Closed Orders', icon: <Archive size={20} />, roles: [UserRole.ADMIN, UserRole.MANAGER, UserRole.VIEWER] },
  { id: 'masters', label: 'Masters', icon: <Settings size={20} />, roles: [UserRole.ADMIN] },
];

export const STATUS_COLORS: Record<OrderStatus, string> = {
  [OrderStatus.NEW]: 'bg-blue-100 text-blue-800 border-blue-200',
  [OrderStatus.RM_CHECK]: 'bg-yellow-100 text-yellow-800 border-yellow-200',
  [OrderStatus.DYE_OUT]: 'bg-purple-100 text-purple-800 border-purple-200',
  [OrderStatus.DYE_IN]: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  [OrderStatus.PROCESSING]: 'bg-orange-100 text-orange-800 border-orange-200',
  [OrderStatus.PACKAGING]: 'bg-teal-100 text-teal-800 border-teal-200',
  [OrderStatus.DISPATCH]: 'bg-green-100 text-green-800 border-green-200',
  [OrderStatus.CLOSED]: 'bg-gray-100 text-gray-800 border-gray-200',
};

export const INITIAL_ORDERS = [
  {
    id: '1',
    orderNo: 'ORD-2024-001',
    orderDate: '2024-03-20',
    customerId: 'cust-1',
    productId: 'prod-1',
    shade: 'Royal Blue',
    quantity: 500,
    unit: 'Kg',
    deliveryDate: '2024-04-10',
    status: OrderStatus.PROCESSING,
    priority: 'High',
    remarks: 'Rush order for spring collection',
    attachments: [],
    isDelayed: false
  },
  {
    id: '2',
    orderNo: 'ORD-2024-002',
    orderDate: '2024-03-21',
    customerId: 'cust-2',
    productId: 'prod-2',
    shade: 'Crimson Red',
    quantity: 1200,
    unit: 'Mtrs',
    deliveryDate: '2024-03-25',
    status: OrderStatus.RM_CHECK,
    priority: 'Medium',
    remarks: 'Awaiting yarn arrival',
    attachments: [],
    isDelayed: true
  }
];

export const MOCK_CUSTOMERS = [
  { id: 'cust-1', name: 'Al-Farooq Textiles', contact: '+91 9876543210' },
  { id: 'cust-2', name: 'Metro Fashion Hub', contact: '+91 8887776665' },
];

export const MOCK_PRODUCTS = [
  { id: 'prod-1', name: 'Cotton 40s', category: 'Yarn' },
  { id: 'prod-2', name: 'Polyester Blend', category: 'Fabric' },
];
