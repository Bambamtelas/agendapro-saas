export type UserRole = 'superadmin' | 'owner' | 'staff';
export type LicenseStatus = 'trial' | 'expired' | 'pending_payment' | 'active_lifetime' | 'suspended';
export type AppointmentStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'no_show';
export type WhatsAppStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  avatar_url: string;
  role: UserRole;
  created_at: string;
}

export interface Company {
  id: string;
  name: string;
  slug: string;
  business_type: string;
  owner_id: string;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  logo_url: string;
  cover_url: string;
  primary_color: string;
  is_deleted: boolean;
  created_at: string;
}

export interface License {
  id: string;
  company_id: string;
  status: LicenseStatus;
  trial_started_at: string;
  trial_ends_at: string;
  activated_at: string | null;
  activation_type: 'payment' | 'manual' | null;
  activation_reason: string;
}

export interface PublicPlatformConfig {
  app_name: string;
  activation_price: number;
  trial_hours: number;
  currency: string;
  activation_message: string;
  support_email: string;
  support_whatsapp: string;
}

export interface Service {
  id: string;
  company_id: string;
  name: string;
  description: string;
  image_url: string;
  price: number;
  duration_minutes: number;
  buffer_minutes: number;
  is_active: boolean;
}

export interface Professional {
  id: string;
  company_id: string;
  name: string;
  photo_url: string;
  phone: string;
  whatsapp: string;
  email: string;
  specialty: string;
  is_active: boolean;
}

export interface Customer {
  id: string;
  company_id: string;
  name: string;
  phone: string;
  whatsapp: string;
  email: string;
  notes: string;
  total_spent: number;
  created_at: string;
}

export interface Appointment {
  id: string;
  company_id: string;
  customer_id: string;
  professional_id: string;
  service_id: string;
  start_at: string;
  end_at: string;
  price: number;
  status: AppointmentStatus;
  source: 'manual' | 'online';
  notes: string;
  customers?: Customer;
  professionals?: Professional;
  services?: Service;
}
