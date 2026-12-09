export type TrashItemType = 'patient' | 'album' | 'photo';

export interface TrashItem {
  key: string;
  type: TrashItemType;
  id: number;
  title: string;
  patientName: string;
  deletedAt: string;
  uri: string | null;
  fileSize: number | null;
}
