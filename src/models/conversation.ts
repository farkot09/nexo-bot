export type ConversationStep =
  | 'idle'
  | 'awaiting_full_name'
  | 'awaiting_nit'
  | 'awaiting_business_name'
  | 'awaiting_appointment'
  | 'awaiting_date_selection'
  | 'awaiting_time_selection';

export interface ConversationPayload {
  fullName?: string;
  nit?: string;
  businessName?: string;
  selectedDate?: string;
}

export interface ConversationSession {
  phone: string;
  step: ConversationStep;
  payload: ConversationPayload;
}

export interface Customer {
  id: number;
  phone: string;
  whatsappJid: string | null;
  fullName: string;
  nit: string;
  businessName: string;
}

export interface Appointment {
  id: number;
  dailyTurnNumber: number;
  customerId: number;
  appointmentDate: string;
  appointmentHour: number;
  startAt: Date;
  status: 'pending' | 'canceled' | 'completed' | 'expired';
}
