import { useState } from 'react';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export default function NewAlbumScreen() {
  const safeAreaInsets = useSafeAreaInsets();
  const theme = useTheme();
  const router = useRouter();
  
  // Podemos receber o nome/id do paciente por parâmetro se precisarmos vincular o álbum a ele
  const { patientName } = useLocalSearchParams();

  // Estados do formulário
  const [albumName, setAlbumName] = useState('');
  const [description, setDescription] = useState('');

  // Validação simples (apenas nome é obrigatório)
  const isFormValid = albumName.trim().length > 0;

  const handleSave = () => {
    if (!isFormValid) return;

    // TODO: Lógica para inserir o álbum no banco de dados
    console.log('Salvando novo álbum:', { albumName, description, patientName });
    
    // Retorna para a tela anterior
    router.back();
  };

  return (
    <ThemedView style={styles.screenWrapper}>
      <ScrollView
        style={[styles.scrollView, { backgroundColor: theme.background }]}
        contentContainerStyle={[
          styles.contentContainer, 
          { paddingTop: safeAreaInsets.top + Spacing.four, paddingBottom: safeAreaInsets.bottom + 100 }
        ]}
      >
        <ThemedView style={styles.header}>
          <ThemedText type="title">Novo Álbum</ThemedText>
          {patientName && (
            <ThemedText type="default" style={styles.subtitle}>
              Paciente: {patientName}
            </ThemedText>
          )}
        </ThemedView>

        <ThemedView style={styles.formContainer}>
          
          {/* Campo: Nome do Álbum (Obrigatório) */}
          <ThemedView style={styles.inputGroup}>
            <ThemedText type="defaultSemiBold" style={styles.label}>
              Nome do Álbum <ThemedText style={styles.requiredAsterisk}>*</ThemedText>
            </ThemedText>
            <ThemedView style={[styles.inputWrapper, { backgroundColor: theme.text ? `${theme.text}10` : '#f2f2f7' }]}>
              <SymbolView name="folder" size={20} tintColor={theme.text ? `${theme.text}60` : '#8e8e93'} />
              <TextInput
                style={[styles.input, { color: theme.text }]}
                placeholder="Ex: Úlcera sacral"
                placeholderTextColor={theme.text ? `${theme.text}60` : '#8e8e93'}
                value={albumName}
                onChangeText={setAlbumName}
                autoFocus
              />
            </ThemedView>
            <ThemedText style={styles.helperText}>
              Nomeie de forma clara para identificar a lesão ou a região do corpo.
            </ThemedText>
          </ThemedView>

          {/* Campo: Descrição (Opcional) */}
          <ThemedView style={styles.inputGroup}>
            <ThemedText type="defaultSemiBold" style={styles.label}>Descrição (Opcional)</ThemedText>
            <ThemedView style={[styles.inputAreaWrapper, { backgroundColor: theme.text ? `${theme.text}10` : '#f2f2f7' }]}>
              <TextInput
                style={[styles.textArea, { color: theme.text }]}
                placeholder="Contexto clínico, detalhes do local ou observações do caso..."
                placeholderTextColor={theme.text ? `${theme.text}60` : '#8e8e93'}
                value={description}
                onChangeText={setDescription}
                multiline
                numberOfLines={5}
                textAlignVertical="top"
              />
            </ThemedView>
          </ThemedView>

        </ThemedView>
      </ScrollView>

      {/* Botão Flutuante de Salvar */}
      <Pressable 
        onPress={handleSave}
        disabled={!isFormValid}
        style={({ pressed }) => [
          styles.saveButton,
          { bottom: safeAreaInsets.bottom + Spacing.four },
          { backgroundColor: isFormValid ? '#0a7ea4' : (theme.text ? `${theme.text}30` : '#d1d1d6') },
          pressed && isFormValid && styles.saveButtonPressed
        ]}
      >
        <SymbolView name="checkmark" size={24} tintColor="#ffffff" />
        <ThemedText style={styles.saveButtonText}>Criar Álbum</ThemedText>
      </Pressable>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screenWrapper: { flex: 1 },
  scrollView: { flex: 1 },
  contentContainer: { paddingHorizontal: Spacing.four },
  
  header: { marginBottom: Spacing.six },
  subtitle: { opacity: 0.7, marginTop: Spacing.one },
  
  formContainer: { gap: Spacing.five },
  
  inputGroup: { gap: Spacing.two },
  label: { fontSize: 15, opacity: 0.9, marginLeft: 4 },
  requiredAsterisk: { color: '#ef4444' },
  helperText: { fontSize: 12, opacity: 0.5, marginLeft: 4, marginTop: -4 },
  
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Platform.OS === 'ios' ? 12 : 8,
    gap: Spacing.three,
  },
  input: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 0,
  },
  
  inputAreaWrapper: {
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  textArea: {
    fontSize: 16,
    minHeight: 120, // Altura maior para a descrição
  },
  
  saveButton: {
    position: 'absolute',
    left: Spacing.four,
    right: Spacing.four,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.four,
    paddingVertical: Spacing.four,
    gap: Spacing.two,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 4.65 },
      android: { elevation: 6 },
    }),
  },
  saveButtonPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.9,
  },
  saveButtonText: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '600',
  },
});