import { model, type Types } from 'mongoose';

import { clientSchema } from '../schemas/clientSchema.js';

export interface DocumentClient {
  _id: Types.ObjectId;
  nom: string;
  nom_normalise?: string | null;
  type?: 'particulier' | 'entreprise';
  entreprise?: string | null;
  telephone: string | null;
  telephone_normalise?: string | null;
  email?: string | null;
  adresse: string | null;
  ville?: string | null;
  notes?: string | null;
  origine?: 'manuel' | 'site' | 'migration';
  actif: boolean;
  created_at: Date;
  updated_at: Date;
}

export const ClientModel = model('Client', clientSchema, 'clients');
