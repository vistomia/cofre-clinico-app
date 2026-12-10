import { useCallback, useEffect, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInUp,
  ZoomIn,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppPalette, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { markTutorialCompleted } from '@/services/tutorial';

type TutorialSlideId =
  | 'security'
  | 'patients'
  | 'pin-link'
  | 'compare'
  | 'management';

interface TutorialSlide {
  id: TutorialSlideId;
  eyebrow: string;
  title: string;
  description: string;
  highlights: { icon: AppIconName; text: string }[];
}

const TUTORIAL_SLIDES: TutorialSlide[] = [
  {
    id: 'security',
    eyebrow: 'Privacidade e LGPD',
    title: 'Seu cofre clínico local e protegido',
    description:
      'Todas as imagens e prontuários ficam isolados no dispositivo, protegidos por biometria ou PIN e fora da galeria pública.',
    highlights: [
      { icon: 'checkmark.shield.fill', text: 'Imagens salvas sem EXIF e fora da galeria do aparelho' },
      { icon: 'lock.fill', text: 'Bloqueio automático ao sair ou por inatividade' },
    ],
  },
  {
    id: 'patients',
    eyebrow: 'Organização clínica',
    title: 'Pacientes, consentimento e álbuns',
    description:
      'Cadastre pacientes com número de prontuário, acompanhe o consentimento LGPD e organize lesões em álbuns cronológicos.',
    highlights: [
      { icon: 'person', text: 'Busca rápida por nome ou prontuário e favoritos' },
      { icon: 'folder', text: 'Linha do tempo por data em cada álbum clínico' },
    ],
  },
  {
    id: 'pin-link',
    eyebrow: 'Marcações inteligentes',
    title: 'Marque pontos e vincule um novo álbum',
    description:
      'Toque sobre qualquer pinta ou lesão na foto para criar um ponto com medição e vincular a um álbum existente ou criar um novo álbum na hora.',
    highlights: [
      {
        icon: 'mappin.and.ellipse',
        text: 'Ative o modo marcação no topo da foto e toque exatamente sobre a lesão',
      },
      {
        icon: 'folder.badge.plus',
        text: 'Crie um novo álbum direto no ponto para acompanhar aquela lesão separadamente',
      },
      {
        icon: 'chevron.right',
        text: 'Depois, basta tocar no ponto marcado para abrir o álbum vinculado',
      },
    ],
  },
  {
    id: 'compare',
    eyebrow: 'Evolução clínica',
    title: 'Compare fotos Antes e Depois lado a lado',
    description:
      'Selecione 2 fotos de um álbum para analisar a evolução da lesão em tela dividida, com zoom sincronizado ou independente.',
    highlights: [
      {
        icon: 'checkmark.circle',
        text: 'Segure em uma foto (ou use "Comparar Fotos" no menu) e selecione 2 imagens',
      },
      {
        icon: 'rectangle.split.2x1',
        text: 'Aproxime as duas imagens juntas ou ajuste cada lado individualmente',
      },
      {
        icon: 'ruler',
        text: 'Visualize datas e evolução clínica com clareza em tela cheia',
      },
    ],
  },
  {
    id: 'management',
    eyebrow: 'Controle total',
    title: 'Compartilhe, recupere e gerencie espaço',
    description:
      'Compartilhe imagens com outros aplicativos quando precisar, restaure itens da lixeira e acompanhe o armazenamento real.',
    highlights: [
      { icon: 'square.and.arrow.up', text: 'Compartilhamento seguro direto da foto ou do álbum' },
      { icon: 'internaldrive', text: 'Lixeira com retenção configurável e uso por paciente' },
    ],
  },
];

const SECURITY_PILLS = [
  {
    id: 'gallery',
    icon: 'eye.slash' as AppIconName,
    label: 'Fora da galeria',
    detail: 'Nenhuma foto clínica aparece misturada com fotos pessoais do aparelho.',
  },
  {
    id: 'lock',
    icon: 'lock.fill' as AppIconName,
    label: 'Bloqueio ativo',
    detail: 'Ao alternar de aplicativo ou após inatividade, o cofre exige biometria ou PIN.',
  },
  {
    id: 'local',
    icon: 'checkmark.shield.fill' as AppIconName,
    label: '100% local',
    detail: 'Os registros permanecem armazenados localmente sob seu controle.',
  },
] as const;

const PIN_LINK_STEPS = [
  { id: 0, label: '1. Marcar ponto' },
  { id: 1, label: '2. Novo álbum' },
  { id: 2, label: '3. Abrir vínculo' },
] as const;

const COMPARE_STEPS = [
  { id: 0, label: '1. Selecionar 2 fotos' },
  { id: 1, label: '2. Antes / Depois' },
] as const;

const SAMPLE_ALBUM_THUMBS = [
  { id: 'f1', date: '02/11', selected: true, lesionSize: 22 },
  { id: 'f2', date: '18/11', selected: false, lesionSize: 17 },
  { id: 'f3', date: '01/12', selected: false, lesionSize: 14 },
  { id: 'f4', date: '09/12', selected: true, lesionSize: 11 },
] as const;

function SecurityPreview() {
  const [selectedId, setSelectedId] = useState<(typeof SECURITY_PILLS)[number]['id']>('gallery');
  const activePill = SECURITY_PILLS.find((item) => item.id === selectedId) ?? SECURITY_PILLS[0];

  return (
    <View style={styles.previewCard}>
      <View style={styles.previewShieldBadge}>
        <AppIcon name="checkmark.shield.fill" size={32} color="#ffffff" />
      </View>

      <View style={styles.previewPillRow}>
        {SECURITY_PILLS.map((pill) => {
          const isSelected = pill.id === selectedId;
          return (
            <Pressable
              key={pill.id}
              onPress={() => setSelectedId(pill.id)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.interactiveChip,
                isSelected && styles.interactiveChipActive,
                pressed && styles.pressed,
              ]}
            >
              <AppIcon
                name={pill.icon}
                size={13}
                color={isSelected ? '#ffffff' : AppPalette.primary}
              />
              <Text
                style={[styles.interactiveChipText, isSelected && styles.interactiveChipTextActive]}
              >
                {pill.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.previewTipBox}>
        <Text style={styles.previewTipText}>{activePill.detail}</Text>
      </View>
    </View>
  );
}

function PatientsPreview() {
  const [hasConsent, setHasConsent] = useState(true);

  return (
    <View style={styles.previewCard}>
      <View style={styles.mockPatientRow}>
        <View style={styles.mockPatientAvatar}>
          <Text style={styles.mockPatientInitial}>M</Text>
        </View>

        <View style={styles.mockPatientInfo}>
          <Text style={styles.mockPatientName}>Maria Helena Silva</Text>
          <Text style={styles.mockPatientMeta}>Prontuário #0482 • Dermatologia</Text>
        </View>

        <AppIcon name="star.fill" size={18} color={AppPalette.primary} />
      </View>

      <Pressable
        onPress={() => setHasConsent((prev) => !prev)}
        accessibilityRole="button"
        accessibilityLabel="Alternar status de consentimento de exemplo"
        style={({ pressed }) => [
          styles.mockConsentBanner,
          hasConsent ? styles.mockConsentOk : styles.mockConsentPending,
          pressed && styles.pressed,
        ]}
      >
        <AppIcon
          name={hasConsent ? 'checkmark.circle' : 'exclamationmark.shield'}
          size={16}
          color={hasConsent ? AppPalette.primary : '#b45309'}
        />
        <Text
          style={[
            styles.mockConsentText,
            { color: hasConsent ? AppPalette.primary : '#92400e' },
          ]}
        >
          {hasConsent
            ? 'Consentimento LGPD confirmado (toque para simular)'
            : 'Consentimento pendente — alerta na tela inicial'}
        </Text>
      </Pressable>

      <View style={styles.mockAlbumsRow}>
        <View style={styles.mockAlbumChip}>
          <AppIcon name="folder" size={13} color={AppPalette.primary} />
          <Text style={styles.mockAlbumChipText}>Lesão dorsal • 6 fotos</Text>
        </View>
        <View style={styles.mockAlbumChip}>
          <AppIcon name="folder" size={13} color={AppPalette.primary} />
          <Text style={styles.mockAlbumChipText}>Retorno 30d • 4 fotos</Text>
        </View>
      </View>
    </View>
  );
}

function PinLinkAlbumPreview({ isActive }: { isActive: boolean }) {
  const [step, setStep] = useState<number>(0);
  const [autoPlay, setAutoPlay] = useState(true);

  const rippleScale = useSharedValue(0.8);
  const rippleOpacity = useSharedValue(0.9);
  const badgePulse = useSharedValue(1);

  useEffect(() => {
    if (!isActive) {
      cancelAnimation(rippleScale);
      cancelAnimation(rippleOpacity);
      cancelAnimation(badgePulse);
      return;
    }

    rippleScale.set(
      withRepeat(
        withSequence(
          withTiming(2.1, { duration: 1100, easing: Easing.out(Easing.cubic) }),
          withTiming(0.8, { duration: 0 })
        ),
        -1,
        false
      )
    );

    rippleOpacity.set(
      withRepeat(
        withSequence(
          withTiming(0, { duration: 1100, easing: Easing.out(Easing.cubic) }),
          withTiming(0.85, { duration: 0 })
        ),
        -1,
        false
      )
    );

    badgePulse.set(
      withRepeat(
        withSequence(
          withTiming(1.05, { duration: 700, easing: Easing.inOut(Easing.ease) }),
          withTiming(1, { duration: 700, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        false
      )
    );

    return () => {
      cancelAnimation(rippleScale);
      cancelAnimation(rippleOpacity);
      cancelAnimation(badgePulse);
    };
  }, [badgePulse, isActive, rippleOpacity, rippleScale]);

  useEffect(() => {
    if (!isActive || !autoPlay) return;

    const timer = setInterval(() => {
      setStep((current) => (current + 1) % 3);
    }, 2800);

    return () => clearInterval(timer);
  }, [autoPlay, isActive]);

  const rippleAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: rippleScale.value }],
    opacity: rippleOpacity.value,
  }));

  const pulseAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: badgePulse.value }],
  }));

  const handleSelectStep = (nextStep: number) => {
    setAutoPlay(false);
    setStep(nextStep);
  };

  return (
    <View style={styles.previewCard}>
      {/* Seletor de etapas */}
      <View style={styles.stepTabsRow}>
        {PIN_LINK_STEPS.map((item) => {
          const isSelected = step === item.id;
          return (
            <Pressable
              key={item.id}
              onPress={() => handleSelectStep(item.id)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.stepTabPill,
                isSelected && styles.stepTabPillActive,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.stepTabText, isSelected && styles.stepTabTextActive]}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Palco animado da foto clínica */}
      <View style={styles.pinLinkStage}>
        {/* Mini barra superior do visualizador */}
        <View style={styles.miniViewerHeader}>
          <Text style={styles.miniViewerTitle}>Foto clínica • Dorso</Text>
          <View
            style={[
              styles.miniPinToolButton,
              step === 0 && styles.miniPinToolButtonActive,
            ]}
          >
            <AppIcon name="mappin.and.ellipse" size={13} color="#ffffff" />
            <Text style={styles.miniPinToolText}>
              {step === 0 ? 'Marcando' : 'Ponto ativo'}
            </Text>
          </View>
        </View>

        {/* Área da imagem simulada com lesão e ponto */}
        <View style={styles.pinCanvasArea}>
          {/* Lesão simulada */}
          <View style={styles.simulatedLesionSpot} />

          {/* Onda de toque / pulso animado */}
          <Animated.View style={[styles.pinRippleRing, rippleAnimatedStyle]} />

          {/* Ponto marcado na imagem */}
          <Animated.View
            key={`pin-marker-${step === 2 ? 'linked' : 'plain'}`}
            entering={ZoomIn.duration(260)}
            style={[styles.animatedPinDot, step === 2 && styles.animatedPinDotLinked]}
          >
            {step === 2 ? (
              <AppIcon name="folder" size={11} color="#ffffff" />
            ) : (
              <View style={styles.animatedPinCore} />
            )}
          </Animated.View>

          {/* Rótulo flutuante no passo 0 e passo 2 */}
          {step === 0 && (
            <Animated.View
              entering={FadeInDown.duration(260)}
              style={styles.pinFloatingCallout}
            >
              <AppIcon name="mappin.and.ellipse" size={12} color={AppPalette.secondary} />
              <Text style={styles.pinFloatingCalloutText}>Toque para adicionar ponto</Text>
            </Animated.View>
          )}

          {step === 2 && (
            <Animated.View
              entering={FadeInUp.duration(260)}
              style={[styles.linkedPinPill, pulseAnimatedStyle]}
            >
              <AppIcon name="folder" size={12} color={AppPalette.secondary} />
              <Text style={styles.linkedPinPillText}>Evolução Lesão 1 • 12 mm</Text>
              <AppIcon name="chevron.right" size={11} color={AppPalette.secondary} />
            </Animated.View>
          )}
        </View>

        {/* Passo 1: Mini sheet animado de criar/vincular novo álbum */}
        {step === 1 && (
          <Animated.View entering={FadeInUp.duration(280)} style={styles.miniLinkSheet}>
            <View style={styles.miniLinkSheetHeader}>
              <Text style={styles.miniLinkSheetTitle}>Ponto: Lesão 1 • 12 mm</Text>
              <View style={styles.miniLinkChip}>
                <Text style={styles.miniLinkChipText}>Novo álbum</Text>
              </View>
            </View>

            <Animated.View style={[styles.miniCreateAlbumRow, pulseAnimatedStyle]}>
              <AppIcon name="folder.badge.plus" size={15} color="#ffffff" />
              <Text style={styles.miniCreateAlbumText}>
                Criar e vincular &ldquo;Evolução Lesão 1&rdquo;
              </Text>
              <AppIcon name="checkmark" size={14} color={AppPalette.secondary} />
            </Animated.View>
          </Animated.View>
        )}

        {/* Passo 2: Indicação de navegação direta */}
        {step === 2 && (
          <Animated.View entering={FadeIn.duration(260)} style={styles.miniLinkedFooter}>
            <AppIcon name="folder" size={13} color={AppPalette.secondary} />
            <Text style={styles.miniLinkedFooterText}>
              Toque no ponto para abrir direto o álbum vinculado
            </Text>
          </Animated.View>
        )}
      </View>
    </View>
  );
}

function CompareEvolutionPreview({ isActive }: { isActive: boolean }) {
  const [step, setStep] = useState<number>(1);
  const [autoPlay, setAutoPlay] = useState(true);
  const [syncZoom, setSyncZoom] = useState(true);

  const leftZoom = useSharedValue(1);
  const rightZoom = useSharedValue(1);
  const compareButtonScale = useSharedValue(1);

  useEffect(() => {
    if (!isActive || !autoPlay) return;

    const timer = setInterval(() => {
      setStep((current) => (current === 0 ? 1 : 0));
    }, 3600);

    return () => clearInterval(timer);
  }, [autoPlay, isActive]);

  useEffect(() => {
    if (!isActive) {
      cancelAnimation(leftZoom);
      cancelAnimation(rightZoom);
      cancelAnimation(compareButtonScale);
      return;
    }

    if (step === 0) {
      cancelAnimation(leftZoom);
      cancelAnimation(rightZoom);
      compareButtonScale.set(
        withRepeat(
          withSequence(
            withTiming(1.06, { duration: 650, easing: Easing.inOut(Easing.ease) }),
            withTiming(1, { duration: 650, easing: Easing.inOut(Easing.ease) })
          ),
          -1,
          false
        )
      );
      return;
    }

    cancelAnimation(compareButtonScale);

    if (syncZoom) {
      leftZoom.set(
        withRepeat(
          withSequence(
            withTiming(1.55, { duration: 1100, easing: Easing.inOut(Easing.cubic) }),
            withTiming(1.55, { duration: 350 }),
            withTiming(1, { duration: 1000, easing: Easing.inOut(Easing.cubic) }),
            withTiming(1, { duration: 350 })
          ),
          -1,
          false
        )
      );
      rightZoom.set(
        withRepeat(
          withSequence(
            withTiming(1.55, { duration: 1100, easing: Easing.inOut(Easing.cubic) }),
            withTiming(1.55, { duration: 350 }),
            withTiming(1, { duration: 1000, easing: Easing.inOut(Easing.cubic) }),
            withTiming(1, { duration: 350 })
          ),
          -1,
          false
        )
      );
    } else {
      leftZoom.set(withTiming(1, { duration: 300 }));
      rightZoom.set(
        withRepeat(
          withSequence(
            withTiming(1.7, { duration: 1000, easing: Easing.inOut(Easing.cubic) }),
            withTiming(1.7, { duration: 350 }),
            withTiming(1, { duration: 1000, easing: Easing.inOut(Easing.cubic) }),
            withTiming(1, { duration: 350 })
          ),
          -1,
          false
        )
      );
    }

    return () => {
      cancelAnimation(leftZoom);
      cancelAnimation(rightZoom);
      cancelAnimation(compareButtonScale);
    };
  }, [compareButtonScale, isActive, leftZoom, rightZoom, step, syncZoom]);

  const leftLesionAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: leftZoom.value }],
  }));

  const rightLesionAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: rightZoom.value }],
  }));

  const compareButtonAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: compareButtonScale.value }],
  }));

  const handleSelectStep = (nextStep: number) => {
    setAutoPlay(false);
    setStep(nextStep);
  };

  return (
    <View style={styles.previewCard}>
      {/* Seletor de etapas */}
      <View style={styles.stepTabsRow}>
        {COMPARE_STEPS.map((item) => {
          const isSelected = step === item.id;
          return (
            <Pressable
              key={item.id}
              onPress={() => handleSelectStep(item.id)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.stepTabPill,
                isSelected && styles.stepTabPillActive,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.stepTabText, isSelected && styles.stepTabTextActive]}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {step === 0 ? (
        <Animated.View entering={FadeIn.duration(260)} style={styles.selectCompareStage}>
          <View style={styles.selectThumbsRow}>
            {SAMPLE_ALBUM_THUMBS.map((thumb, idx) => (
              <View
                key={thumb.id}
                style={[styles.selectThumbTile, thumb.selected && styles.selectThumbTileSelected]}
              >
                <View
                  style={[
                    styles.selectThumbLesion,
                    {
                      width: thumb.lesionSize,
                      height: thumb.lesionSize,
                      borderRadius: thumb.lesionSize / 2,
                    },
                  ]}
                />
                <Text style={styles.selectThumbDate}>{thumb.date}</Text>
                {thumb.selected && (
                  <Animated.View
                    entering={ZoomIn.delay(idx * 80).duration(220)}
                    style={styles.selectThumbCheck}
                  >
                    <AppIcon name="checkmark" size={10} color="#ffffff" />
                  </Animated.View>
                )}
              </View>
            ))}
          </View>

          <View style={styles.selectCompareBar}>
            <Text style={styles.selectCompareCount}>2 selecionadas</Text>
            <Animated.View style={[styles.selectCompareCta, compareButtonAnimatedStyle]}>
              <AppIcon name="rectangle.split.2x1" size={13} color="#ffffff" />
              <Text style={styles.selectCompareCtaText}>Comparar</Text>
            </Animated.View>
          </View>
        </Animated.View>
      ) : (
        <Animated.View entering={FadeIn.duration(260)} style={styles.compareStageWrap}>
          <View style={styles.compareStage}>
            {/* Lado Antes */}
            <View style={styles.comparePane}>
              <View style={styles.compareBadge}>
                <Text style={styles.compareBadgeText}>Antes • 02/11</Text>
              </View>

              <View style={styles.compareZoomViewport}>
                <Animated.View
                  style={[
                    styles.compareLesionOuter,
                    { width: 42, height: 42, borderRadius: 21 },
                    leftLesionAnimatedStyle,
                  ]}
                >
                  <View
                    style={[
                      styles.compareLesionInner,
                      { width: 26, height: 26, borderRadius: 13 },
                    ]}
                  />
                </Animated.View>
              </View>

              <Text style={styles.compareMeasure}>14 × 10 mm</Text>
            </View>

            <View style={styles.compareDivider} />

            {/* Lado Depois */}
            <View style={styles.comparePane}>
              <View style={[styles.compareBadge, !syncZoom && styles.compareBadgeHighlighted]}>
                <Text style={styles.compareBadgeText}>Depois • 09/12</Text>
              </View>

              <View style={styles.compareZoomViewport}>
                <Animated.View
                  style={[
                    styles.compareLesionOuter,
                    { width: 26, height: 26, borderRadius: 13 },
                    rightLesionAnimatedStyle,
                  ]}
                >
                  <View
                    style={[
                      styles.compareLesionInner,
                      { width: 14, height: 14, borderRadius: 7 },
                    ]}
                  />
                </Animated.View>
              </View>

              <Text style={styles.compareMeasure}>7 × 5 mm</Text>
            </View>
          </View>

          {/* Toggle interativo do modo de zoom */}
          <View style={styles.compareControlsRow}>
            <Pressable
              onPress={() => {
                setAutoPlay(false);
                setSyncZoom((prev) => !prev);
              }}
              accessibilityRole="button"
              accessibilityLabel="Alternar modo de zoom da comparação"
              style={({ pressed }) => [
                styles.interactiveChip,
                syncZoom && styles.interactiveChipActive,
                pressed && styles.pressed,
              ]}
            >
              <AppIcon
                name="arrow.up.left.and.arrow.down.right"
                size={12}
                color={syncZoom ? '#ffffff' : AppPalette.primary}
              />
              <Text
                style={[styles.interactiveChipText, syncZoom && styles.interactiveChipTextActive]}
              >
                {syncZoom ? 'Zoom conjunto ativo' : 'Zoom individual ativo'}
              </Text>
            </Pressable>

            <View style={styles.evolutionDeltaPill}>
              <Text style={styles.evolutionDeltaText}>Toque para alternar</Text>
            </View>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

function ManagementPreview() {
  const rows: { icon: AppIconName; title: string; subtitle: string; badge: string }[] = [
    {
      icon: 'square.and.arrow.up',
      title: 'Compartilhar imagem',
      subtitle: 'Envie para outros apps com nome limpo',
      badge: 'Exportar',
    },
    {
      icon: 'trash',
      title: 'Lixeira recuperável',
      subtitle: 'Restaure itens dentro do prazo configurado',
      badge: '30 dias',
    },
    {
      icon: 'internaldrive',
      title: 'Armazenamento real',
      subtitle: 'Espaço ocupado por cada paciente e lixeira',
      badge: 'Local',
    },
  ];

  return (
    <View style={styles.previewCard}>
      {rows.map((row, index) => (
        <View
          key={row.title}
          style={[styles.managementRow, index < rows.length - 1 && styles.managementRowBorder]}
        >
          <View style={styles.managementIconWrap}>
            <AppIcon name={row.icon} size={17} color={AppPalette.primary} />
          </View>
          <View style={styles.managementTextWrap}>
            <Text style={styles.managementTitle}>{row.title}</Text>
            <Text style={styles.managementSubtitle}>{row.subtitle}</Text>
          </View>
          <View style={styles.managementBadge}>
            <Text style={styles.managementBadgeText}>{row.badge}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function SlidePreview({ id, isActive }: { id: TutorialSlideId; isActive: boolean }) {
  switch (id) {
    case 'security':
      return <SecurityPreview />;
    case 'patients':
      return <PatientsPreview />;
    case 'pin-link':
      return <PinLinkAlbumPreview isActive={isActive} />;
    case 'compare':
      return <CompareEvolutionPreview isActive={isActive} />;
    case 'management':
      return <ManagementPreview />;
  }
}

export default function TutorialScreen() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const isReplay = mode === 'replay';

  const safeAreaInsets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const theme = useTheme();
  const router = useRouter();
  const db = useSQLiteContext();

  const flatListRef = useRef<FlatList<TutorialSlide>>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFinishing, setIsFinishing] = useState(false);

  const isLastSlide = currentIndex === TUTORIAL_SLIDES.length - 1;

  const handleComplete = useCallback(async () => {
    if (isFinishing) return;
    setIsFinishing(true);

    try {
      await markTutorialCompleted(db);
      if (isReplay) {
        router.back();
      } else {
        router.replace('/(tabs)');
      }
    } finally {
      setIsFinishing(false);
    }
  }, [db, isFinishing, isReplay, router]);

  const handleGoToIndex = useCallback((targetIndex: number) => {
    const clamped = Math.max(0, Math.min(TUTORIAL_SLIDES.length - 1, targetIndex));
    setCurrentIndex(clamped);
    flatListRef.current?.scrollToIndex({ index: clamped, animated: true });
  }, []);

  const handleMomentumScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (width <= 0) return;
      const computed = Math.round(event.nativeEvent.contentOffset.x / width);
      const clamped = Math.max(0, Math.min(TUTORIAL_SLIDES.length - 1, computed));
      setCurrentIndex(clamped);
    },
    [width]
  );

  const getItemLayout = useCallback(
    (_data: ArrayLike<TutorialSlide> | null | undefined, index: number) => ({
      length: width,
      offset: width * index,
      index,
    }),
    [width]
  );

  const renderSlide = useCallback(
    ({ item, index }: { item: TutorialSlide; index: number }) => (
      <ScrollView
        style={{ width }}
        contentContainerStyle={styles.slideScrollContent}
        showsVerticalScrollIndicator={false}
      >
        <SlidePreview id={item.id} isActive={index === currentIndex} />

        <View style={styles.textBlock}>
          <View style={[styles.eyebrowPill, { backgroundColor: theme.secondary }]}>
            <Text style={[styles.eyebrowText, { color: theme.primary }]}>{item.eyebrow}</Text>
          </View>

          <ThemedText style={[styles.slideTitle, { color: theme.text }]}>{item.title}</ThemedText>

          <ThemedText style={[styles.slideDescription, { color: theme.textSecondary }]}>
            {item.description}
          </ThemedText>

          <View style={styles.highlightsList}>
            {item.highlights.map((highlight) => (
              <View
                key={highlight.text}
                style={[styles.highlightRow, { backgroundColor: theme.secondary }]}
              >
                <View style={[styles.highlightIconWrap, { backgroundColor: `${theme.primary}18` }]}>
                  <AppIcon name={highlight.icon} size={16} color={theme.primary} />
                </View>
                <ThemedText style={[styles.highlightText, { color: theme.text }]}>
                  {highlight.text}
                </ThemedText>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    ),
    [currentIndex, theme.primary, theme.secondary, theme.text, theme.textSecondary, width]
  );

  return (
    <ThemedView style={[styles.screenWrapper, { backgroundColor: theme.background }]}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: isReplay }} />

      <LinearGradient
        colors={[theme.secondary, theme.background, theme.background]}
        locations={[0, 0.35, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      {/* Barra superior */}
      <View
        style={[
          styles.topBar,
          { paddingTop: Math.max(safeAreaInsets.top, 12) + 6 },
        ]}
      >
        {isReplay ? (
          <Pressable
            onPress={() => router.back()}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Voltar"
            style={({ pressed }) => [styles.topIconButton, pressed && styles.pressed]}
          >
            <AppIcon name="chevron.left" size={24} color={theme.text} />
          </Pressable>
        ) : (
          <View style={[styles.stepPill, { backgroundColor: theme.secondary }]}>
            <Text style={[styles.stepPillText, { color: theme.primary }]}>
              {currentIndex + 1} de {TUTORIAL_SLIDES.length}
            </Text>
          </View>
        )}

        {isReplay && (
          <ThemedText style={[styles.replayTitle, { color: theme.text }]}>
            Tutorial do aplicativo
          </ThemedText>
        )}

        {!isLastSlide ? (
          <Pressable
            onPress={() => void handleComplete()}
            disabled={isFinishing}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={isReplay ? 'Fechar tutorial' : 'Pular tutorial'}
            style={({ pressed }) => [styles.skipButton, pressed && styles.pressed]}
          >
            <Text style={[styles.skipText, { color: theme.primary }]}>
              {isReplay ? 'Fechar' : 'Pular'}
            </Text>
          </Pressable>
        ) : (
          <View style={styles.skipPlaceholder} />
        )}
      </View>

      {/* Carrossel */}
      <FlatList
        ref={flatListRef}
        data={TUTORIAL_SLIDES}
        keyExtractor={(item) => item.id}
        renderItem={renderSlide}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        getItemLayout={getItemLayout}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        bounces={false}
        style={styles.flex}
      />

      {/* Rodapé com indicadores e navegação */}
      <View
        style={[
          styles.footer,
          { paddingBottom: Math.max(safeAreaInsets.bottom, 16) + 12 },
        ]}
      >
        <View style={styles.dotsRow}>
          {TUTORIAL_SLIDES.map((slide, index) => {
            const isActive = index === currentIndex;
            return (
              <Pressable
                key={slide.id}
                onPress={() => handleGoToIndex(index)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Ir para passo ${index + 1}`}
                style={[
                  styles.dot,
                  isActive
                    ? [styles.dotActive, { backgroundColor: theme.primary }]
                    : { backgroundColor: `${theme.primary}30` },
                ]}
              />
            );
          })}
        </View>

        <View style={styles.footerButtons}>
          {currentIndex > 0 && (
            <Pressable
              onPress={() => handleGoToIndex(currentIndex - 1)}
              disabled={isFinishing}
              accessibilityRole="button"
              accessibilityLabel="Passo anterior"
              style={({ pressed }) => [
                styles.secondaryButton,
                { backgroundColor: theme.secondary },
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.secondaryButtonText, { color: theme.primary }]}>Anterior</Text>
            </Pressable>
          )}

          <Pressable
            onPress={() => {
              if (isLastSlide) {
                void handleComplete();
              } else {
                handleGoToIndex(currentIndex + 1);
              }
            }}
            disabled={isFinishing}
            accessibilityRole="button"
            accessibilityLabel={
              isLastSlide
                ? isReplay
                  ? 'Concluir tutorial'
                  : 'Começar a usar o Cofre Clínico'
                : 'Próximo passo'
            }
            style={({ pressed }) => [
              styles.primaryButton,
              { backgroundColor: theme.primary },
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.primaryButtonText}>
              {isLastSlide ? (isReplay ? 'Concluir' : 'Começar a usar') : 'Próximo'}
            </Text>
            {!isLastSlide && <AppIcon name="chevron.right" size={16} color="#ffffff" />}
          </Pressable>
        </View>
      </View>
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 8,
    gap: 8,
  },
  topIconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -8,
  },
  replayTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
  },
  stepPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  stepPillText: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  skipButton: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  skipText: {
    fontSize: 14,
    fontWeight: '700',
  },
  skipPlaceholder: {
    width: 56,
  },
  slideScrollContent: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 20,
    gap: 20,
  },
  previewCard: {
    backgroundColor: '#ffffff',
    borderRadius: 24,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(3, 98, 89, 0.12)',
    shadowColor: '#036259',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
  },
  previewShieldBadge: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: AppPalette.primary,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  previewPillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  interactiveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: AppPalette.secondary,
  },
  interactiveChipActive: {
    backgroundColor: AppPalette.primary,
  },
  interactiveChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: AppPalette.primary,
  },
  interactiveChipTextActive: {
    color: '#ffffff',
  },
  previewTipBox: {
    backgroundColor: '#f2f7f6',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  previewTipText: {
    fontSize: 13,
    lineHeight: 19,
    color: AppPalette.text,
    textAlign: 'center',
  },
  stepTabsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  stepTabPill: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 12,
    backgroundColor: AppPalette.secondary,
    alignItems: 'center',
  },
  stepTabPillActive: {
    backgroundColor: AppPalette.primary,
  },
  stepTabText: {
    fontSize: 11,
    fontWeight: '700',
    color: AppPalette.primary,
  },
  stepTabTextActive: {
    color: '#ffffff',
  },
  pinLinkStage: {
    borderRadius: 18,
    backgroundColor: '#0f2b28',
    padding: 12,
    gap: 10,
    overflow: 'hidden',
  },
  miniViewerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  miniViewerTitle: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 12,
    fontWeight: '600',
  },
  miniPinToolButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  miniPinToolButtonActive: {
    backgroundColor: AppPalette.primary,
  },
  miniPinToolText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  pinCanvasArea: {
    height: 112,
    borderRadius: 14,
    backgroundColor: '#193d39',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  simulatedLesionSpot: {
    width: 44,
    height: 36,
    borderRadius: 20,
    backgroundColor: 'rgba(230, 248, 247, 0.18)',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(230, 248, 247, 0.45)',
  },
  pinRippleRing: {
    position: 'absolute',
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: AppPalette.secondary,
  },
  animatedPinDot: {
    position: 'absolute',
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: AppPalette.primary,
    borderWidth: 2,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  animatedPinDotLinked: {
    backgroundColor: '#05877b',
  },
  animatedPinCore: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ffffff',
  },
  pinFloatingCallout: {
    position: 'absolute',
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: 'rgba(4, 29, 26, 0.85)',
  },
  pinFloatingCalloutText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '600',
  },
  linkedPinPill: {
    position: 'absolute',
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: AppPalette.primary,
    borderWidth: 1,
    borderColor: 'rgba(230, 248, 247, 0.45)',
  },
  linkedPinPillText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  miniLinkSheet: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 10,
    gap: 8,
  },
  miniLinkSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  miniLinkSheetTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: AppPalette.text,
  },
  miniLinkChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: AppPalette.secondary,
  },
  miniLinkChipText: {
    fontSize: 10,
    fontWeight: '700',
    color: AppPalette.primary,
  },
  miniCreateAlbumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: AppPalette.primary,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 11,
  },
  miniCreateAlbumText: {
    flex: 1,
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  miniLinkedFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(230, 248, 247, 0.12)',
  },
  miniLinkedFooterText: {
    color: AppPalette.secondary,
    fontSize: 11,
    fontWeight: '600',
  },
  selectCompareStage: {
    borderRadius: 18,
    backgroundColor: '#f2f7f6',
    padding: 12,
    gap: 12,
  },
  selectThumbsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  selectThumbTile: {
    flex: 1,
    aspectRatio: 0.92,
    borderRadius: 12,
    backgroundColor: '#193d39',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  selectThumbTileSelected: {
    borderColor: AppPalette.primary,
    backgroundColor: '#12332f',
  },
  selectThumbLesion: {
    backgroundColor: 'rgba(230, 248, 247, 0.42)',
    borderWidth: 1.5,
    borderColor: AppPalette.secondary,
  },
  selectThumbDate: {
    position: 'absolute',
    bottom: 5,
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 10,
    fontWeight: '700',
  },
  selectThumbCheck: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: AppPalette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectCompareBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ffffff',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  selectCompareCount: {
    fontSize: 12,
    fontWeight: '700',
    color: AppPalette.text,
  },
  selectCompareCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: AppPalette.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  selectCompareCtaText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  compareStageWrap: {
    gap: 10,
  },
  compareStage: {
    height: 152,
    borderRadius: 16,
    backgroundColor: '#133531',
    flexDirection: 'row',
    overflow: 'hidden',
  },
  comparePane: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
  },
  compareDivider: {
    width: 2,
    backgroundColor: 'rgba(230, 248, 247, 0.65)',
  },
  compareBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  compareBadgeHighlighted: {
    backgroundColor: AppPalette.primary,
  },
  compareBadgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  compareZoomViewport: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  compareLesionOuter: {
    backgroundColor: 'rgba(230, 248, 247, 0.2)',
    borderWidth: 1.5,
    borderColor: 'rgba(230, 248, 247, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  compareLesionInner: {
    backgroundColor: 'rgba(230, 248, 247, 0.55)',
  },
  compareMeasure: {
    color: AppPalette.secondary,
    fontSize: 12,
    fontWeight: '700',
  },
  compareControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  evolutionDeltaPill: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#f2f7f6',
  },
  evolutionDeltaText: {
    fontSize: 11,
    fontWeight: '600',
    color: AppPalette.textSecondary,
  },
  mockPatientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  mockPatientAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: AppPalette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mockPatientInitial: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '700',
  },
  mockPatientInfo: {
    flex: 1,
    gap: 2,
  },
  mockPatientName: {
    fontSize: 15,
    fontWeight: '700',
    color: AppPalette.text,
  },
  mockPatientMeta: {
    fontSize: 12,
    color: AppPalette.textSecondary,
  },
  mockConsentBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  mockConsentOk: {
    backgroundColor: AppPalette.secondary,
  },
  mockConsentPending: {
    backgroundColor: '#fef3c7',
  },
  mockConsentText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  mockAlbumsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  mockAlbumChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: '#f2f7f6',
  },
  mockAlbumChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: AppPalette.text,
  },
  managementRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
  },
  managementRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(3, 98, 89, 0.14)',
  },
  managementIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: AppPalette.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  managementTextWrap: {
    flex: 1,
    gap: 2,
  },
  managementTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: AppPalette.text,
  },
  managementSubtitle: {
    fontSize: 11,
    color: AppPalette.textSecondary,
  },
  managementBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: '#f2f7f6',
  },
  managementBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: AppPalette.primary,
  },
  textBlock: {
    gap: 10,
  },
  eyebrowPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 12,
  },
  eyebrowText: {
    fontSize: 12,
    fontWeight: '700',
  },
  slideTitle: {
    fontSize: 23,
    fontWeight: '700',
    lineHeight: 29,
  },
  slideDescription: {
    fontSize: 14,
    lineHeight: 21,
  },
  highlightsList: {
    gap: 9,
    marginTop: 4,
  },
  highlightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 16,
  },
  highlightIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  highlightText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: Spacing.two,
    gap: 16,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dotActive: {
    width: 24,
  },
  footerButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  secondaryButton: {
    minHeight: 50,
    paddingHorizontal: 18,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontSize: 15,
    fontWeight: '700',
  },
  primaryButton: {
    flex: 1,
    minHeight: 50,
    borderRadius: 25,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 20,
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.78,
  },
});
