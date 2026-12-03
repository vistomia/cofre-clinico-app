import { useCallback, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { usePatients } from '@/hooks/use-patients';
import { useTheme } from '@/hooks/use-theme';

const RETENTION_OPTIONS = [
  { id: '7', label: '7 dias' },
  { id: '15', label: '15 dias' },
  { id: '30', label: '30 dias' },
  { id: '60', label: '60 dias' },
  { id: '90', label: '90 dias' },
  { id: 'never', label: 'Nunca apagar automaticamente' },
  { id: 'custom', label: 'Personalizado' },
] as const;

type RetentionOptionId = (typeof RETENTION_OPTIONS)[number]['id'];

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

interface SettingsRowProps {
  icon: AppIconName;
  title: string;
  subtitle?: string;
  rightText?: string;
  danger?: boolean;
  isFirst: boolean;
  isLast: boolean;
  onPress: () => void;
}

function SettingsRow({
  icon,
  title,
  subtitle,
  rightText,
  danger = false,
  isFirst,
  isLast,
  onPress,
}: SettingsRowProps) {
  const theme = useTheme();
  const radiusStyle = getSegmentedRadius(isFirst, isLast);
  const accentColor = danger ? '#c92a2a' : theme.primary;
  const iconBg = danger ? 'rgba(201, 42, 42, 0.12)' : `${theme.primary}18`;

  return (
    <View style={!isLast && styles.segmentedGap}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={title}
        style={({ pressed }) => [
          styles.rowCard,
          radiusStyle,
          { backgroundColor: pressed ? theme.backgroundSelected : theme.secondary },
        ]}
      >
        <View style={[styles.rowIconCircle, { backgroundColor: iconBg }]}>
          <AppIcon name={icon} size={20} color={accentColor} />
        </View>

        <View style={styles.rowContent}>
          <ThemedText
            type="smallBold"
            style={[styles.rowTitle, danger && styles.dangerText]}
            numberOfLines={1}
          >
            {title}
          </ThemedText>
          {Boolean(subtitle) && (
            <ThemedText
              type="small"
              style={[styles.rowSubtitle, { color: danger ? '#b83b3b' : theme.textSecondary }]}
              numberOfLines={1}
            >
              {subtitle}
            </ThemedText>
          )}
        </View>

        {Boolean(rightText) && (
          <View style={[styles.rowBadge, { backgroundColor: `${theme.primary}16` }]}>
            <ThemedText style={[styles.rowBadgeText, { color: theme.primary }]}>
              {rightText}
            </ThemedText>
          </View>
        )}

        <AppIcon name="chevron.right" size={18} color={accentColor} />
      </Pressable>
    </View>
  );
}

export default function ConfigScreen() {
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();
  const { patients, loadPatients } = usePatients();

  const [retentionId, setRetentionId] = useState<RetentionOptionId>('30');
  const [customDays, setCustomDays] = useState(45);
  const [customDaysInput, setCustomDaysInput] = useState('45');
  const [isEditingCustom, setIsEditingCustom] = useState(false);
  const [isRetentionModalVisible, setIsRetentionModalVisible] = useState(false);

  useFocusEffect(
    useCallback(() => {
      loadPatients();
    }, [loadPatients])
  );

  const selectedRetention =
    RETENTION_OPTIONS.find((item) => item.id === retentionId) ?? RETENTION_OPTIONS[2];

  const resolvedRetentionLabel =
    retentionId === 'custom'
      ? `${customDays} ${customDays === 1 ? 'dia' : 'dias'}`
      : selectedRetention.label;

  const resolvedRetentionBadge =
    retentionId === 'never' ? 'Manual' : resolvedRetentionLabel;

  const parsedCustomDays = Number(customDaysInput.replace(/\D/g, ''));
  const isCustomDaysValid =
    Number.isFinite(parsedCustomDays) && parsedCustomDays >= 1 && parsedCustomDays <= 3650;

  const handleOpenRetentionModal = () => {
    setCustomDaysInput(String(customDays));
    setIsEditingCustom(retentionId === 'custom');
    setIsRetentionModalVisible(true);
  };

  const handleApplyCustomDays = () => {
    if (!isCustomDaysValid) return;
    setCustomDays(parsedCustomDays);
    setRetentionId('custom');
    setIsEditingCustom(false);
    setIsRetentionModalVisible(false);
  };

  const bottomPadding = safeAreaInsets.bottom + BottomTabInset + 40;

  return (
    <ThemedView style={[styles.screenWrapper, { backgroundColor: theme.background }]}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.contentContainer,
          {
            paddingTop: Math.max(safeAreaInsets.top, Spacing.three) + Spacing.two,
            paddingBottom: bottomPadding,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Cabeçalho */}
        <View style={styles.header}>
          <ThemedText style={[styles.headerTitle, { color: theme.text }]}>
            Configurações
          </ThemedText>
          <View style={[styles.mockupTag, { backgroundColor: theme.secondary }]}>
            <ThemedText style={[styles.mockupTagText, { color: theme.primary }]}>
              Mockup
            </ThemedText>
          </View>
        </View>

        {/* Resumo do Cofre Clínico (Pacientes cadastrados) */}
        <View style={[styles.summaryCard, { backgroundColor: theme.secondary }]}>
          <View style={styles.summaryTopRow}>
            <View style={[styles.summaryIconWrap, { backgroundColor: theme.primary }]}>
              <AppIcon name="person" size={22} color="#ffffff" />
            </View>
            <View style={styles.summaryTextWrap}>
              <ThemedText style={[styles.summaryLabel, { color: theme.personName }]}>
                Pacientes cadastrados
              </ThemedText>
              <ThemedText style={[styles.summaryCount, { color: theme.text }]}>
                {patients.length}
              </ThemedText>
            </View>
          </View>

          <View style={[styles.summaryDivider, { backgroundColor: `${theme.primary}18` }]} />

          <View style={styles.summaryMetricsRow}>
            <View style={styles.metricItem}>
              <ThemedText style={[styles.metricValue, { color: theme.text }]}>4,8 GB</ThemedText>
              <ThemedText style={[styles.metricLabel, { color: theme.textSecondary }]}>
                Espaço usado
              </ThemedText>
            </View>
            <View style={[styles.metricVerticalDivider, { backgroundColor: `${theme.primary}18` }]} />
            <View style={styles.metricItem}>
              <ThemedText style={[styles.metricValue, { color: theme.text }]}>148</ThemedText>
              <ThemedText style={[styles.metricLabel, { color: theme.textSecondary }]}>
                Fotos clínicas
              </ThemedText>
            </View>
            <View style={[styles.metricVerticalDivider, { backgroundColor: `${theme.primary}18` }]} />
            <View style={styles.metricItem}>
              <ThemedText style={[styles.metricValue, { color: theme.text }]}>12</ThemedText>
              <ThemedText style={[styles.metricLabel, { color: theme.textSecondary }]}>
                Na lixeira
              </ThemedText>
            </View>
          </View>
        </View>

        {/* Armazenamento e Lixeira */}
        <View style={styles.sectionBlock}>
          <ThemedText type="smallBold" style={styles.sectionLabel}>
            Armazenamento e lixeira
          </ThemedText>

          <View>
            <SettingsRow
              icon="internaldrive"
              title="Gerenciar armazenamento"
              isFirst
              isLast={false}
              onPress={() => router.push('/config/storage')}
            />
            <SettingsRow
              icon="trash"
              title="Lixeira"
              isFirst={false}
              isLast={false}
              onPress={() =>
                router.push({
                  pathname: '/config/trash',
                  params: { retention: resolvedRetentionLabel },
                })
              }
            />
            <SettingsRow
              icon="calendar"
              title="Retenção na lixeira"
              rightText={resolvedRetentionBadge}
              isFirst={false}
              isLast={false}
              onPress={handleOpenRetentionModal}
            />
            <SettingsRow
              icon="icloud"
              title="Backup"
              isFirst={false}
              isLast
              onPress={() => router.push('/config/backup')}
            />
          </View>
        </View>

        {/* Zona de perigo / Wipeout */}
        <View style={styles.sectionBlock}>
          <ThemedText type="smallBold" style={[styles.sectionLabel, styles.dangerText]}>
            Segurança e dados
          </ThemedText>

          <View>
            <SettingsRow
              icon="exclamationmark.shield"
              title="Apagar todos os dados"
              danger
              isFirst
              isLast
              onPress={() => router.push('/config/wipeout')}
            />
          </View>
        </View>

        {/* Sobre */}
        <View style={styles.sectionBlock}>
          <View>
            <SettingsRow
              icon="info.circle"
              title="Sobre"
              rightText="v1.0.0"
              isFirst
              isLast
              onPress={() => router.push('/config/about')}
            />
          </View>
        </View>
      </ScrollView>

      {/* Modal: Preferência de retenção na lixeira */}
      <Modal
        visible={isRetentionModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsRetentionModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setIsRetentionModalVisible(false)}
          />
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: theme.background,
                borderColor: theme.secondary,
                paddingBottom: Math.max(safeAreaInsets.bottom, 20),
              },
            ]}
          >
            <View style={[styles.modalHandle, { backgroundColor: theme.backgroundSelected }]} />

            <View style={styles.modalHeader}>
              <View style={styles.flex}>
                <ThemedText style={styles.modalTitle}>Retenção na lixeira</ThemedText>
                <ThemedText type="small" style={{ color: theme.textSecondary }}>
                  Defina por quanto tempo fotos excluídas ficam recuperáveis.
                </ThemedText>
              </View>
              <Pressable
                onPress={() => setIsRetentionModalVisible(false)}
                hitSlop={8}
                style={({ pressed }) => [
                  styles.modalCloseButton,
                  { backgroundColor: theme.secondary },
                  pressed && styles.pressed,
                ]}
              >
                <AppIcon name="xmark" size={16} color={theme.primary} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              style={styles.modalScroll}
            >
              <View style={styles.optionsList}>
                {RETENTION_OPTIONS.map((option, index) => {
                  const isCustomOption = option.id === 'custom';
                  const isSelected = isCustomOption
                    ? retentionId === 'custom' || isEditingCustom
                    : option.id === retentionId && !isEditingCustom;
                  const radiusStyle = getSegmentedRadius(
                    index === 0,
                    index === RETENTION_OPTIONS.length - 1
                  );

                  return (
                    <View
                      key={option.id}
                      style={index < RETENTION_OPTIONS.length - 1 && styles.segmentedGap}
                    >
                      <Pressable
                        onPress={() => {
                          if (isCustomOption) {
                            setIsEditingCustom(true);
                          } else {
                            setIsEditingCustom(false);
                            setRetentionId(option.id);
                            setIsRetentionModalVisible(false);
                          }
                        }}
                        style={({ pressed }) => [
                          styles.optionRow,
                          radiusStyle,
                          {
                            backgroundColor: isSelected
                              ? theme.backgroundSelected
                              : pressed
                                ? theme.backgroundSelected
                                : theme.secondary,
                          },
                        ]}
                      >
                        <View style={styles.optionTextWrap}>
                          <ThemedText type="smallBold" style={styles.optionTitle}>
                            {isCustomOption && retentionId === 'custom' && !isEditingCustom
                              ? `Personalizado (${customDays} ${customDays === 1 ? 'dia' : 'dias'})`
                              : option.label}
                          </ThemedText>
                        </View>
                        {isSelected && (
                          <View
                            style={[styles.optionCheckCircle, { backgroundColor: theme.primary }]}
                          >
                            <AppIcon name="checkmark" size={13} color="#ffffff" />
                          </View>
                        )}
                      </Pressable>
                    </View>
                  );
                })}
              </View>

              {isEditingCustom && (
                <View style={[styles.customBox, { backgroundColor: theme.secondary }]}>
                  <View style={styles.customInputRow}>
                    <TextInput
                      value={customDaysInput}
                      onChangeText={(text) => setCustomDaysInput(text.replace(/\D/g, '').slice(0, 4))}
                      keyboardType="number-pad"
                      placeholder="Ex: 45"
                      placeholderTextColor={theme.textSecondary}
                      autoFocus
                      style={[
                        styles.customInput,
                        {
                          backgroundColor: theme.background,
                          color: theme.text,
                          borderColor: theme.primary,
                        },
                      ]}
                    />
                    <ThemedText type="smallBold" style={styles.customUnitLabel}>
                      {parsedCustomDays === 1 ? 'dia' : 'dias'}
                    </ThemedText>

                    <Pressable
                      onPress={handleApplyCustomDays}
                      disabled={!isCustomDaysValid}
                      style={({ pressed }) => [
                        styles.customApplyButton,
                        { backgroundColor: theme.primary },
                        !isCustomDaysValid && styles.disabledControl,
                        pressed && isCustomDaysValid && styles.pressed,
                      ]}
                    >
                      <Text style={styles.customApplyText}>Aplicar</Text>
                    </Pressable>
                  </View>

                  <ThemedText style={[styles.customHint, { color: theme.textSecondary }]}>
                    Informe um valor entre 1 e 3650 dias.
                  </ThemedText>
                </View>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
    gap: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '700',
    lineHeight: 34,
  },
  mockupTag: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  mockupTagText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  summaryCard: {
    borderRadius: 22,
    padding: 16,
    gap: 14,
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  summaryIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryTextWrap: {
    flex: 1,
  },
  summaryLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  summaryCount: {
    fontSize: 30,
    fontWeight: '700',
    lineHeight: 36,
    fontVariant: ['tabular-nums'],
  },
  summaryDivider: {
    height: StyleSheet.hairlineWidth,
  },
  summaryMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  metricItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  metricValue: {
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
  metricVerticalDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
  },
  sectionBlock: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 13,
    paddingHorizontal: 8,
    letterSpacing: 0.2,
  },
  segmentedGap: {
    marginBottom: 3,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 14,
    gap: 12,
  },
  rowIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowContent: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 15,
  },
  rowSubtitle: {
    fontSize: 12,
  },
  rowBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  rowBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  dangerText: {
    color: '#c92a2a',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 26, 24, 0.48)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 10,
    gap: 14,
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '700',
    marginBottom: 2,
  },
  modalCloseButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalScroll: {
    maxHeight: 460,
  },
  optionsList: {
    paddingTop: 2,
  },
  customBox: {
    marginTop: 12,
    borderRadius: 16,
    padding: 12,
    gap: 8,
  },
  customInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  customInput: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  customUnitLabel: {
    fontSize: 14,
  },
  customApplyButton: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  customApplyText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  customHint: {
    fontSize: 11,
  },
  disabledControl: {
    opacity: 0.42,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 12,
  },
  optionTextWrap: {
    flex: 1,
    gap: 2,
  },
  optionTitle: {
    fontSize: 15,
  },
  optionCheckCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
});
