import { useCallback, useMemo, useState } from 'react';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AppIcon } from '@/components/ui/app-icon';
import { BottomTabInset, Spacing } from '@/constants/theme';
import {
  isSameLocalDay,
  useHomeDashboard,
  type ClinicalSessionSummary,
  type TodayAttendedPatient,
} from '@/hooks/use-home-dashboard';
import { useTheme } from '@/hooks/use-theme';

function getGreeting(now: Date): string {
  const hour = now.getHours();
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

function formatFullDatePtBr(date: Date): string {
  const weekdays = [
    'Domingo',
    'Segunda-feira',
    'Terça-feira',
    'Quarta-feira',
    'Quinta-feira',
    'Sexta-feira',
    'Sábado',
  ];
  const months = [
    'janeiro',
    'fevereiro',
    'março',
    'abril',
    'maio',
    'junho',
    'julho',
    'agosto',
    'setembro',
    'outubro',
    'novembro',
    'dezembro',
  ];
  return `${weekdays[date.getDay()]}, ${date.getDate()} de ${months[date.getMonth()]}`;
}

function formatTime(date: Date): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function formatSessionTimestamp(date: Date, now: Date): string {
  const time = formatTime(date);
  if (isSameLocalDay(date, now)) {
    return `Hoje às ${time}`;
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameLocalDay(date, yesterday)) {
    return `Ontem às ${time}`;
  }

  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month} às ${time}`;
}

function getSegmentedRadius(isFirst: boolean, isLast: boolean): ViewStyle {
  if (isFirst && isLast) return { borderRadius: 20 };
  if (isFirst) {
    return {
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      borderBottomLeftRadius: 6,
      borderBottomRightRadius: 6,
    };
  }
  if (isLast) {
    return {
      borderTopLeftRadius: 6,
      borderTopRightRadius: 6,
      borderBottomLeftRadius: 20,
      borderBottomRightRadius: 20,
    };
  }
  return { borderRadius: 6 };
}

const TODAY_PREVIEW_LIMIT = 5;

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();
  const { data, loading, loadDashboard } = useHomeDashboard();
  const [refreshing, setRefreshing] = useState(false);
  const [showAllToday, setShowAllToday] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void loadDashboard();
    }, [loadDashboard])
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadDashboard();
    setRefreshing(false);
  }, [loadDashboard]);

  const now = useMemo(() => new Date(), []);
  const greeting = getGreeting(now);
  const todayLabel = formatFullDatePtBr(now);
  const bottomPadding = insets.bottom + BottomTabInset + 28;

  const handleStartSession = useCallback(() => {
    router.navigate('/(tabs)/camera');
  }, [router]);

  const handleOpenPatient = useCallback(
    (patientId: number, patientName: string) => {
      router.push({
        pathname: '/patient/[id]',
        params: { id: String(patientId), name: patientName },
      });
    },
    [router]
  );

  const handleOpenSessionAlbum = useCallback(
    (session: ClinicalSessionSummary) => {
      router.push({
        pathname: '/album/[id]',
        params: {
          id: String(session.albumId),
          name: session.albumName,
          patientName: session.patientName,
        },
      });
    },
    [router]
  );

  const visibleTodayPatients = showAllToday
    ? data.todayPatients
    : data.todayPatients.slice(0, TODAY_PREVIEW_LIMIT);
  const hasMoreToday = data.todayPatients.length > TODAY_PREVIEW_LIMIT;

  const renderTodayPatientRow = (
    item: TodayAttendedPatient,
    index: number,
    total: number,
    hasFooterToggle: boolean
  ) => {
    const isFirst = index === 0;
    const isLast = index === total - 1 && !hasFooterToggle;
    const radiusStyle = getSegmentedRadius(isFirst, isLast);
    const formattedTimes = item.sessionTimes.slice(0, 3).map(formatTime).join(' • ');

    return (
      <View key={item.patientId} style={!isLast && styles.segmentedGap}>
        <Pressable
          onPress={() => handleOpenPatient(item.patientId, item.patientName)}
          accessibilityRole="button"
          accessibilityLabel={`Abrir paciente ${item.patientName}`}
          style={({ pressed }) => [
            styles.todayCard,
            radiusStyle,
            { backgroundColor: pressed ? theme.backgroundSelected : theme.secondary },
          ]}
        >
          <View style={[styles.avatarCircle, { backgroundColor: `${theme.primary}1F` }]}>
            {item.patientAvatarUri ? (
              <Image
                source={{ uri: item.patientAvatarUri }}
                style={styles.avatarImage}
                contentFit="cover"
              />
            ) : (
              <ThemedText style={[styles.avatarInitial, { color: theme.primary }]}>
                {item.patientName.trim().charAt(0).toUpperCase() || '?'}
              </ThemedText>
            )}
          </View>

          <View style={styles.todayInfo}>
            <View style={styles.todayTopRow}>
              <View style={styles.nameWithRecord}>
                <ThemedText
                  type="smallBold"
                  style={[styles.cardTitle, { color: theme.personName }]}
                  numberOfLines={1}
                >
                  {item.patientName}
                </ThemedText>
                <ThemedText
                  style={[styles.recordInline, { color: theme.textSecondary }]}
                  numberOfLines={1}
                >
                  #{item.patientRecord}
                </ThemedText>
              </View>

              <View style={[styles.timePill, { backgroundColor: `${theme.primary}18` }]}>
                <AppIcon name="clock" size={11} color={theme.primary} />
                <ThemedText style={[styles.timePillText, { color: theme.primary }]}>
                  {formattedTimes}
                </ThemedText>
              </View>
            </View>

            {Boolean(item.patientSector) && (
              <ThemedText
                type="small"
                style={[styles.cardSubtitle, { color: theme.textSecondary }]}
                numberOfLines={1}
              >
                {item.patientSector}
              </ThemedText>
            )}

            <ThemedText type="small" style={styles.cardMeta} numberOfLines={1}>
              {item.lastAlbumName} • {item.photoCountToday}{' '}
              {item.photoCountToday === 1 ? 'foto hoje' : 'fotos hoje'}
            </ThemedText>
          </View>

          <AppIcon name="chevron.right" size={16} color={theme.primary} />
        </Pressable>
      </View>
    );
  };

  const renderSessionRow = (session: ClinicalSessionSummary, index: number, total: number) => {
    const isFirst = index === 0;
    const isLast = index === total - 1;
    const radiusStyle = getSegmentedRadius(isFirst, isLast);
    const coverUri = session.previewUris[0];

    return (
      <View key={session.id} style={!isLast && styles.segmentedGap}>
        <Pressable
          onPress={() => handleOpenSessionAlbum(session)}
          accessibilityRole="button"
          accessibilityLabel={`Abrir sessão em ${session.albumName} de ${session.patientName}`}
          style={({ pressed }) => [
            styles.sessionCard,
            radiusStyle,
            { backgroundColor: pressed ? theme.backgroundSelected : theme.secondary },
          ]}
        >
          <View style={styles.sessionThumbBox}>
            {coverUri ? (
              <Image source={{ uri: coverUri }} style={styles.sessionThumbImage} contentFit="cover" />
            ) : (
              <AppIcon name="photo.stack" size={22} color={theme.primary} />
            )}
          </View>

          <View style={styles.sessionInfo}>
            <View style={styles.nameWithRecord}>
              <ThemedText
                type="smallBold"
                style={[styles.cardTitle, { color: theme.personName }]}
                numberOfLines={1}
              >
                {session.patientName}
              </ThemedText>
              <ThemedText
                style={[styles.recordInline, { color: theme.textSecondary }]}
                numberOfLines={1}
              >
                #{session.patientRecord}
              </ThemedText>
            </View>

            <View style={styles.sessionDestinationRow}>
              <AppIcon name="folder" size={13} color={theme.primary} />
              <ThemedText
                type="small"
                style={[styles.sessionAlbumText, { color: theme.text }]}
                numberOfLines={1}
              >
                {session.albumName}
              </ThemedText>
            </View>

            <View style={styles.sessionFooterRow}>
              <AppIcon name="clock" size={11} color={theme.textSecondary} />
              <ThemedText
                type="small"
                style={[styles.sessionTimeText, { color: theme.textSecondary }]}
                numberOfLines={1}
              >
                {formatSessionTimestamp(session.latestAt, now)} • {session.photoCount}{' '}
                {session.photoCount === 1 ? 'foto' : 'fotos'}
              </ThemedText>
            </View>
          </View>

          <AppIcon name="chevron.right" size={16} color={theme.primary} />
        </Pressable>
      </View>
    );
  };

  return (
    <ThemedView style={[styles.screenWrapper, { backgroundColor: theme.background }]}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.contentContainer,
          {
            paddingTop: Math.max(insets.top, Spacing.three) + Spacing.two,
            paddingBottom: bottomPadding,
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
      >
        {/* Cabeçalho */}
        <View style={styles.headerRow}>
          <View style={styles.headerTextWrap}>
            <ThemedText style={[styles.greetingTitle, { color: theme.text }]}>
              {greeting}
            </ThemedText>
            <ThemedText type="small" style={[styles.dateSubtitle, { color: theme.textSecondary }]}>
              {todayLabel}
            </ThemedText>
          </View>

          <View style={[styles.brandBadge, { backgroundColor: theme.secondary }]}>
            <AppIcon name="checkmark.shield.fill" size={18} color={theme.primary} />
          </View>
        </View>

        {/* Botão Principal no Topo: Iniciar Nova Sessão */}
        <Pressable
          onPress={handleStartSession}
          accessibilityRole="button"
          accessibilityLabel="Iniciar nova sessão na câmera"
          style={({ pressed }) => [
            styles.startSessionButton,
            { backgroundColor: theme.primary },
            pressed && styles.pressed,
          ]}
        >
          <View style={styles.startSessionIconWrap}>
            <AppIcon name="camera.fill" size={24} color="#ffffff" />
          </View>
          <View style={styles.startSessionTextWrap}>
            <ThemedText style={styles.startSessionTitle}>Iniciar nova sessão</ThemedText>
            <ThemedText style={styles.startSessionSubtitle}>
              Abrir câmera clínica para registro seguro
            </ThemedText>
          </View>
          <AppIcon name="chevron.right" size={20} color="#ffffff" />
        </Pressable>

        {/* Ações rápidas */}
        <View style={styles.quickActionsRow}>
          <Pressable
            onPress={() => router.push('/patient/new')}
            accessibilityRole="button"
            accessibilityLabel="Cadastrar novo paciente"
            style={({ pressed }) => [
              styles.quickActionCard,
              { backgroundColor: pressed ? theme.backgroundSelected : theme.secondary },
            ]}
          >
            <AppIcon name="person.badge.plus" size={18} color={theme.primary} />
            <ThemedText type="smallBold" style={styles.quickActionText}>
              Novo paciente
            </ThemedText>
          </Pressable>

          <Pressable
            onPress={() => router.navigate('/(tabs)/pacientes')}
            accessibilityRole="button"
            accessibilityLabel="Abrir agenda de pacientes"
            style={({ pressed }) => [
              styles.quickActionCard,
              { backgroundColor: pressed ? theme.backgroundSelected : theme.secondary },
            ]}
          >
            <AppIcon name="person" size={18} color={theme.primary} />
            <ThemedText type="smallBold" style={styles.quickActionText}>
              Agenda
            </ThemedText>
          </Pressable>
        </View>

        {/* Alerta de LGPD pendente (exibe apenas quando houver pendências) */}
        {data.pendingConsentCount > 0 && data.firstPendingConsentPatient && (
          <Pressable
            onPress={() =>
              handleOpenPatient(
                data.firstPendingConsentPatient!.id,
                data.firstPendingConsentPatient!.name
              )
            }
            accessibilityRole="button"
            accessibilityLabel="Revisar pendências de LGPD"
            style={({ pressed }) => [
              styles.alertCard,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.alertIconWrap}>
              <AppIcon name="exclamationmark.shield" size={19} color="#b45309" />
            </View>
            <View style={styles.alertTextWrap}>
              <ThemedText type="smallBold" style={styles.alertTitle}>
                {data.pendingConsentCount === 1
                  ? '1 paciente com LGPD pendente'
                  : `${data.pendingConsentCount} pacientes com LGPD pendente`}
              </ThemedText>
              <ThemedText type="small" style={styles.alertSubtitle}>
                Toque para revisar o registro de consentimento
              </ThemedText>
            </View>
            <AppIcon name="chevron.right" size={16} color="#b45309" />
          </Pressable>
        )}

        {/* Atendidos hoje */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <ThemedText type="smallBold" style={styles.sectionLabel}>
              Atendidos hoje
            </ThemedText>
            {data.todayPatients.length > 0 && (
              <ThemedText type="small" style={[styles.sectionCount, { color: theme.textSecondary }]}>
                {data.todayPatients.length}{' '}
                {data.todayPatients.length === 1 ? 'paciente' : 'pacientes'}
              </ThemedText>
            )}
          </View>

          {loading ? (
            <ActivityIndicator style={styles.loader} color={theme.primary} />
          ) : data.todayPatients.length === 0 ? (
            <View style={[styles.emptyCard, { backgroundColor: theme.secondary }]}>
              <AppIcon name="calendar" size={24} color={theme.primary} />
              <ThemedText type="small" style={[styles.emptyText, { color: theme.textSecondary }]}>
                Nenhum atendimento registrado hoje ainda.
              </ThemedText>
            </View>
          ) : (
            <View>
              {visibleTodayPatients.map((item, idx) =>
                renderTodayPatientRow(item, idx, visibleTodayPatients.length, hasMoreToday)
              )}

              {hasMoreToday && (
                <Pressable
                  onPress={() => setShowAllToday((current) => !current)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    showAllToday ? 'Mostrar menos atendidos hoje' : 'Mostrar mais atendidos hoje'
                  }
                  style={({ pressed }) => [
                    styles.expandListButton,
                    { backgroundColor: pressed ? theme.backgroundSelected : theme.secondary },
                  ]}
                >
                  <ThemedText type="smallBold" style={{ color: theme.primary }}>
                    {showAllToday ? 'Mostrar menos' : 'Mostrar mais'}
                  </ThemedText>
                  <View style={showAllToday && styles.chevronRotated}>
                    <AppIcon name="chevron.down" size={16} color={theme.primary} />
                  </View>
                </Pressable>
              )}
            </View>
          )}
        </View>

        {/* Pacientes favoritos (acesso rápido) */}
        {data.favoritePatients.length > 0 && (
          <View style={styles.sectionBlock}>
            <ThemedText type="smallBold" style={styles.sectionLabel}>
              Favoritos
            </ThemedText>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.favoritesTrack}
            >
              {data.favoritePatients.map((patient) => (
                <Pressable
                  key={patient.id}
                  onPress={() => handleOpenPatient(patient.id, patient.name)}
                  accessibilityRole="button"
                  accessibilityLabel={`Abrir paciente favorito ${patient.name}`}
                  style={({ pressed }) => [
                    styles.favoriteChip,
                    { backgroundColor: pressed ? theme.backgroundSelected : theme.secondary },
                  ]}
                >
                  <View style={[styles.favoriteAvatar, { backgroundColor: `${theme.primary}1F` }]}>
                    {patient.avatarUri ? (
                      <Image
                        source={{ uri: patient.avatarUri }}
                        style={styles.avatarImage}
                        contentFit="cover"
                      />
                    ) : (
                      <ThemedText style={[styles.favoriteInitial, { color: theme.primary }]}>
                        {patient.name.trim().charAt(0).toUpperCase() || '?'}
                      </ThemedText>
                    )}
                  </View>
                  <ThemedText
                    type="smallBold"
                    style={[styles.favoriteName, { color: theme.personName }]}
                    numberOfLines={1}
                  >
                    {patient.name.split(' ')[0]}
                  </ThemedText>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Últimas sessões */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <ThemedText type="smallBold" style={styles.sectionLabel}>
              Últimas sessões
            </ThemedText>
            {data.totalPhotos > 0 && (
              <ThemedText type="small" style={[styles.sectionCount, { color: theme.textSecondary }]}>
                {data.totalPhotos} {data.totalPhotos === 1 ? 'foto no cofre' : 'fotos no cofre'}
              </ThemedText>
            )}
          </View>

          {loading ? (
            <ActivityIndicator style={styles.loader} color={theme.primary} />
          ) : data.recentSessions.length === 0 ? (
            <Pressable
              onPress={handleStartSession}
              accessibilityRole="button"
              accessibilityLabel="Iniciar primeira sessão clínica"
              style={({ pressed }) => [
                styles.emptyCard,
                { backgroundColor: pressed ? theme.backgroundSelected : theme.secondary },
              ]}
            >
              <AppIcon name="photo.stack" size={24} color={theme.primary} />
              <ThemedText type="small" style={[styles.emptyText, { color: theme.textSecondary }]}>
                Nenhuma sessão registrada ainda. Toque em Iniciar nova sessão para capturar fotos.
              </ThemedText>
            </Pressable>
          ) : (
            <View>
              {data.recentSessions.map((session, idx) =>
                renderSessionRow(session, idx, data.recentSessions.length)
              )}
            </View>
          )}
        </View>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screenWrapper: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 16,
    gap: 16,
  },

  /* Cabeçalho */
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerTextWrap: {
    flex: 1,
    gap: 2,
  },
  greetingTitle: {
    fontSize: 26,
    fontWeight: '700',
    lineHeight: 32,
  },
  dateSubtitle: {
    fontSize: 13,
  },
  brandBadge: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Botão Principal */
  startSessionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 22,
    gap: 14,
  },
  startSessionIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  startSessionTextWrap: {
    flex: 1,
    gap: 2,
  },
  startSessionTitle: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '700',
  },
  startSessionSubtitle: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 12,
  },

  /* Ações rápidas */
  quickActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  quickActionCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 16,
  },
  quickActionText: {
    fontSize: 14,
  },

  /* Alerta LGPD */
  alertCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(245, 158, 11, 0.13)',
    borderWidth: 1,
    borderColor: 'rgba(217, 119, 6, 0.25)',
  },
  alertIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertTextWrap: {
    flex: 1,
    gap: 1,
  },
  alertTitle: {
    color: '#92400e',
    fontSize: 13,
  },
  alertSubtitle: {
    color: '#b45309',
    fontSize: 12,
  },

  /* Seções */
  sectionBlock: {
    gap: 8,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
  },
  sectionLabel: {
    fontSize: 14,
    letterSpacing: 0.2,
  },
  sectionCount: {
    fontSize: 12,
  },
  segmentedGap: {
    marginBottom: 3,
  },

  /* Atendidos hoje */
  todayCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 12,
  },
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarInitial: {
    fontSize: 17,
    fontWeight: '700',
  },
  todayInfo: {
    flex: 1,
    gap: 2,
  },
  todayTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  nameWithRecord: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
    minWidth: 0,
  },
  cardTitle: {
    fontSize: 15,
    flexShrink: 1,
  },
  recordInline: {
    fontSize: 12,
    fontWeight: '600',
    opacity: 0.72,
    fontVariant: ['tabular-nums'],
  },
  timePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  timePillText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  cardSubtitle: {
    fontSize: 12,
  },
  cardMeta: {
    fontSize: 12,
    opacity: 0.72,
  },
  expandListButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  chevronRotated: {
    transform: [{ rotate: '180deg' }],
  },

  /* Favoritos */
  favoritesTrack: {
    flexDirection: 'row',
    gap: 10,
  },
  favoriteChip: {
    width: 78,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 18,
    alignItems: 'center',
    gap: 6,
  },
  favoriteAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  favoriteInitial: {
    fontSize: 16,
    fontWeight: '700',
  },
  favoriteName: {
    fontSize: 12,
    textAlign: 'center',
  },

  /* Últimas sessões */
  sessionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 12,
    gap: 12,
  },
  sessionThumbBox: {
    position: 'relative',
    width: 54,
    height: 54,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#061a18',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sessionThumbImage: {
    width: '100%',
    height: '100%',
  },
  sessionInfo: {
    flex: 1,
    gap: 2,
  },
  sessionDestinationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  sessionAlbumText: {
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  sessionFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 1,
  },
  sessionTimeText: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },

  /* Estados vazios / carregamento */
  loader: {
    marginVertical: Spacing.four,
  },
  emptyCard: {
    borderRadius: 20,
    paddingVertical: 20,
    paddingHorizontal: 16,
    alignItems: 'center',
    gap: 8,
  },
  emptyText: {
    textAlign: 'center',
    fontSize: 13,
  },
  pressed: {
    opacity: 0.75,
  },
});
