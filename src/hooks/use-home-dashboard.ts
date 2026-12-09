import { useCallback, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';

import type { Patient } from '@/database';
import type { PatientRow } from '@/database/types/patient';

interface RecentPhotoJoinRow {
  photo_id: number;
  photo_uri: string;
  photo_created_at: string;
  album_id: number;
  album_name: string;
  patient_id: number;
  patient_name: string;
  patient_record: string;
  patient_avatar_uri: string | null;
  patient_sector: string | null;
}

export interface ClinicalSessionSummary {
  id: string;
  albumId: number;
  albumName: string;
  patientId: number;
  patientName: string;
  patientRecord: string;
  patientAvatarUri: string | null;
  photoCount: number;
  previewUris: string[];
  startedAt: Date;
  latestAt: Date;
}

export interface TodayAttendedPatient {
  patientId: number;
  patientName: string;
  patientRecord: string;
  patientAvatarUri: string | null;
  patientSector: string | null;
  lastAlbumId: number;
  lastAlbumName: string;
  albumNamesToday: string[];
  photoCountToday: number;
  sessionTimes: Date[];
  firstAt: Date;
  latestAt: Date;
}

export interface HomeDashboardData {
  todayPatients: TodayAttendedPatient[];
  recentSessions: ClinicalSessionSummary[];
  favoritePatients: Patient[];
  totalPatients: number;
  totalPhotos: number;
  photosTodayCount: number;
  pendingConsentCount: number;
  firstPendingConsentPatient: Patient | null;
}

const EMPTY_DASHBOARD: HomeDashboardData = {
  todayPatients: [],
  recentSessions: [],
  favoritePatients: [],
  totalPatients: 0,
  totalPhotos: 0,
  photosTodayCount: 0,
  pendingConsentCount: 0,
  firstPendingConsentPatient: null,
};

const SESSION_WINDOW_MS = 15 * 60 * 1000; // 15 minutos no mesmo álbum = mesma sessão

export function parseSqliteDate(value: string): Date {
  const trimmed = value.trim();
  const normalized = trimmed.includes('T') ? trimmed : `${trimmed.replace(' ', 'T')}Z`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? new Date(trimmed) : parsed;
}

export function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function mapPatientRow(row: PatientRow): Patient {
  return {
    id: row.id,
    name: row.name,
    medicalRecord: row.medical_record,
    phone: row.phone ?? null,
    dob: row.dob,
    sector: row.sector,
    diagnosis: row.diagnosis,
    notes: row.notes,
    avatarUri: row.avatar_uri,
    consent: row.consent === 1,
    isFavorite: row.is_favorite === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastActivityAt: row.last_activity_at ?? row.updated_at,
  };
}

export function useHomeDashboard() {
  const db = useSQLiteContext();
  const [data, setData] = useState<HomeDashboardData>(EMPTY_DASHBOARD);
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async () => {
    try {
      const [recentRows, statsRow, favoriteRows, pendingConsentRow] = await Promise.all([
        db.getAllAsync<RecentPhotoJoinRow>(
          `SELECT
            ph.id AS photo_id,
            ph.uri AS photo_uri,
            ph.created_at AS photo_created_at,
            a.id AS album_id,
            a.name AS album_name,
            pt.id AS patient_id,
            pt.name AS patient_name,
            pt.medical_record AS patient_record,
            pt.avatar_uri AS patient_avatar_uri,
            pt.sector AS patient_sector
          FROM photos ph
          INNER JOIN albums a ON a.id = ph.album_id
          INNER JOIN patients pt ON pt.id = a.patient_id
          WHERE ph.trashed_at IS NULL AND a.trashed_at IS NULL AND pt.trashed_at IS NULL
          ORDER BY ph.created_at DESC, ph.id DESC
          LIMIT 120`
        ),
        db.getFirstAsync<{
          total_patients: number;
          total_photos: number;
          pending_consent: number;
        }>(
          `SELECT
            (SELECT COUNT(*) FROM patients WHERE trashed_at IS NULL) AS total_patients,
            (SELECT COUNT(*) FROM photos ph JOIN albums a ON a.id = ph.album_id JOIN patients pt ON pt.id = a.patient_id
             WHERE ph.trashed_at IS NULL AND a.trashed_at IS NULL AND pt.trashed_at IS NULL) AS total_photos,
            (SELECT COUNT(*) FROM patients WHERE consent = 0 AND trashed_at IS NULL) AS pending_consent`
        ),
        db.getAllAsync<PatientRow>(
          `SELECT * FROM patients
           WHERE is_favorite = 1 AND trashed_at IS NULL
           ORDER BY name COLLATE NOCASE ASC
           LIMIT 10`
        ),
        db.getFirstAsync<PatientRow>(
          `SELECT * FROM patients
           WHERE consent = 0 AND trashed_at IS NULL
           ORDER BY created_at DESC
           LIMIT 1`
        ),
      ]);

      const now = new Date();

      // Agrupa fotos consecutivas do mesmo álbum dentro de 15 min como uma sessão
      const sessions: ClinicalSessionSummary[] = [];
      for (const row of recentRows) {
        const createdAt = parseSqliteDate(row.photo_created_at);
        const lastSession = sessions[sessions.length - 1];

        if (
          lastSession &&
          lastSession.albumId === row.album_id &&
          Math.abs(lastSession.startedAt.getTime() - createdAt.getTime()) <= SESSION_WINDOW_MS
        ) {
          lastSession.photoCount += 1;
          if (lastSession.previewUris.length < 3) {
            lastSession.previewUris.push(row.photo_uri);
          }
          if (createdAt.getTime() < lastSession.startedAt.getTime()) {
            lastSession.startedAt = createdAt;
          }
        } else {
          sessions.push({
            id: `${row.album_id}_${row.photo_id}`,
            albumId: row.album_id,
            albumName: row.album_name,
            patientId: row.patient_id,
            patientName: row.patient_name,
            patientRecord: row.patient_record,
            patientAvatarUri: row.patient_avatar_uri,
            photoCount: 1,
            previewUris: [row.photo_uri],
            startedAt: createdAt,
            latestAt: createdAt,
          });
        }
      }

      // Pacientes atendidos hoje + álbuns do dia + horário inicial e final
      const todayMap = new Map<number, TodayAttendedPatient>();
      let photosTodayCount = 0;

      for (const row of recentRows) {
        const createdAt = parseSqliteDate(row.photo_created_at);
        if (!isSameLocalDay(createdAt, now)) continue;
        photosTodayCount += 1;

        const existing = todayMap.get(row.patient_id);
        if (existing) {
          existing.photoCountToday += 1;
          if (!existing.albumNamesToday.includes(row.album_name)) {
            existing.albumNamesToday.push(row.album_name);
          }
          if (createdAt.getTime() < existing.firstAt.getTime()) {
            existing.firstAt = createdAt;
          }
          if (createdAt.getTime() > existing.latestAt.getTime()) {
            existing.latestAt = createdAt;
            existing.lastAlbumId = row.album_id;
            existing.lastAlbumName = row.album_name;
          }
        } else {
          todayMap.set(row.patient_id, {
            patientId: row.patient_id,
            patientName: row.patient_name,
            patientRecord: row.patient_record,
            patientAvatarUri: row.patient_avatar_uri,
            patientSector: row.patient_sector,
            lastAlbumId: row.album_id,
            lastAlbumName: row.album_name,
            albumNamesToday: [row.album_name],
            photoCountToday: 1,
            sessionTimes: [],
            firstAt: createdAt,
            latestAt: createdAt,
          });
        }
      }

      for (const session of sessions) {
        if (!isSameLocalDay(session.latestAt, now)) continue;
        const existing = todayMap.get(session.patientId);
        if (existing) {
          existing.sessionTimes.push(session.latestAt);
        }
      }

      const todayPatients = Array.from(todayMap.values()).sort(
        (a, b) => b.latestAt.getTime() - a.latestAt.getTime()
      );

      setData({
        todayPatients,
        recentSessions: sessions.slice(0, 10),
        favoritePatients: favoriteRows.map(mapPatientRow),
        totalPatients: statsRow?.total_patients ?? 0,
        totalPhotos: statsRow?.total_photos ?? 0,
        photosTodayCount,
        pendingConsentCount: statsRow?.pending_consent ?? 0,
        firstPendingConsentPatient: pendingConsentRow ? mapPatientRow(pendingConsentRow) : null,
      });
    } catch (error) {
      console.error('Erro ao carregar painel inicial:', error);
    } finally {
      setLoading(false);
    }
  }, [db]);

  return {
    data,
    loading,
    loadDashboard,
  };
}
