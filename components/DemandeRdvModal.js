// components/DemandeRdvModal.js
// Délégué : demande de rendez-vous à un médecin, sans créneau. Le médecin fixera lui-même
// la date et l'heure. Message, période et moment souhaités sont facultatifs.
import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, Modal, TextInput, TouchableOpacity, ActivityIndicator,
  KeyboardAvoidingView, Platform, ScrollView, Pressable,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DateField from './DateField';
import { creerDemandeRdv } from '../services/api';

const MESSAGE_MAX = 1000;
const PREFERENCES = [
  { valeur: 'INDIFFERENT', libelle: 'Indifférent' },
  { valeur: 'MATIN', libelle: 'Matin' },
  { valeur: 'APRES_MIDI', libelle: 'Après-midi' },
];

/**
 * @param {{ visible: boolean, medecin: { id, nom, prenom, specialite? } | null, onClose: () => void, onSent?: (demande) => void }} props
 */
export default function DemandeRdvModal({ visible, medecin, onClose, onSent }) {
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState('');
  const [dateDebut, setDateDebut] = useState('');
  const [dateFin, setDateFin] = useState('');
  const [preference, setPreference] = useState('INDIFFERENT');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [envoyee, setEnvoyee] = useState(false);

  // Formulaire remis à zéro à chaque ouverture
  useEffect(() => {
    if (visible) {
      setMessage('');
      setDateDebut('');
      setDateFin('');
      setPreference('INDIFFERENT');
      setError('');
      setEnvoyee(false);
    }
  }, [visible]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const envoyer = async () => {
    if (!medecin) return;
    if (dateDebut && dateFin && dateFin < dateDebut) {
      setError('La date de fin doit être après la date de début.');
      return;
    }
    setSending(true);
    setError('');
    try {
      const demande = await creerDemandeRdv({
        medecinId: medecin.id,
        message: message.trim() || undefined,
        dateSouhaiteeDebut: dateDebut || undefined,
        dateSouhaiteeFin: dateFin || undefined,
        preferenceMoment: preference,
      });
      setEnvoyee(true);
      onSent?.(demande);
    } catch (err) {
      setError(err.message || 'Impossible d’envoyer la demande.');
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.flex}>
              <Text style={styles.title}>Demande de rendez-vous</Text>
              {medecin ? (
                <Text style={styles.subtitle}>
                  Dr. {medecin.prenom} {medecin.nom}{medecin.specialite ? ` · ${medecin.specialite}` : ''}
                </Text>
              ) : null}
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityLabel="Fermer">
              <Text style={styles.close}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} keyboardShouldPersistTaps="handled">
            {envoyee ? (
              <View style={styles.success}>
                <Text style={styles.successTitle}>✅ Demande envoyée !</Text>
                <Text style={styles.successText}>
                  Le médecin va vous proposer un créneau. Vous serez notifié et pouvez suivre la demande dans « Mes demandes ».
                </Text>
              </View>
            ) : (
              <>
                <Text style={styles.intro}>
                  Le médecin choisira lui-même la date et l’heure. Vous pouvez lui indiquer vos préférences.
                </Text>

                <Text style={styles.label}>Message (optionnel)</Text>
                <TextInput
                  style={styles.textarea}
                  value={message}
                  onChangeText={setMessage}
                  multiline
                  maxLength={MESSAGE_MAX}
                  textAlignVertical="top"
                  placeholder="Objet de la visite, produit à présenter, contraintes…"
                  placeholderTextColor="#94a3b8"
                />
                <Text style={styles.counter}>{message.length} / {MESSAGE_MAX}</Text>

                <Text style={styles.label}>Période souhaitée (optionnel)</Text>
                <View style={styles.dates}>
                  <View style={styles.flex}>
                    <Text style={styles.small}>Du</Text>
                    <DateField value={dateDebut} onChange={setDateDebut} minimumDate={today} placeholder="—" />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.small}>Au</Text>
                    <DateField
                      value={dateFin}
                      onChange={setDateFin}
                      minimumDate={dateDebut ? new Date(dateDebut + 'T00:00:00') : today}
                      placeholder="—"
                    />
                  </View>
                </View>

                <Text style={styles.label}>Moment préféré</Text>
                <View style={styles.segmented}>
                  {PREFERENCES.map((p, i) => (
                    <TouchableOpacity
                      key={p.valeur}
                      style={[styles.segment, i > 0 && styles.segmentBorder, preference === p.valeur && styles.segmentActive]}
                      onPress={() => setPreference(p.valeur)}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.segmentText, preference === p.valeur && styles.segmentTextActive]}>{p.libelle}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {error ? <Text style={styles.error}>{error}</Text> : null}
              </>
            )}
          </ScrollView>

          <View style={styles.footer}>
            {envoyee ? (
              <TouchableOpacity style={styles.primary} onPress={onClose} activeOpacity={0.85}>
                <Text style={styles.primaryText}>Fermer</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={[styles.primary, sending && styles.disabled]} onPress={envoyer} disabled={sending} activeOpacity={0.85}>
                {sending ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Envoyer la demande</Text>}
              </TouchableOpacity>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(15, 23, 42, 0.45)' },
  sheet: {
    marginTop: 'auto', maxHeight: '90%', backgroundColor: '#ffffff',
    borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 8,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#e2e8f0', marginBottom: 8 },
  header: {
    flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 20, paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: '#f1f5f9',
  },
  title: { fontSize: 17, fontWeight: '800', color: '#0f172a' },
  subtitle: { fontSize: 13, color: '#059669', fontWeight: '600', marginTop: 2 },
  close: { fontSize: 18, color: '#94a3b8', paddingLeft: 12 },
  body: { paddingHorizontal: 20, paddingTop: 14 },
  intro: { fontSize: 13, color: '#64748b', lineHeight: 19, marginBottom: 14 },
  label: { fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.4 },
  small: { fontSize: 12, color: '#94a3b8', marginBottom: 4 },
  textarea: {
    minHeight: 100, backgroundColor: '#ffffff', borderWidth: 1.5, borderColor: '#e2e8f0', borderRadius: 14,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: '#0f172a', lineHeight: 21,
  },
  counter: { alignSelf: 'flex-end', fontSize: 12, color: '#94a3b8', marginTop: 4, marginBottom: 14 },
  dates: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  segmented: { flexDirection: 'row', borderWidth: 1.5, borderColor: '#e2e8f0', borderRadius: 12, overflow: 'hidden', marginBottom: 12 },
  segment: { flex: 1, paddingVertical: 11, alignItems: 'center', backgroundColor: '#ffffff' },
  segmentBorder: { borderLeftWidth: 1.5, borderLeftColor: '#e2e8f0' },
  segmentActive: { backgroundColor: '#059669' },
  segmentText: { fontSize: 13, fontWeight: '600', color: '#475569' },
  segmentTextActive: { color: '#ffffff' },
  error: { color: '#dc2626', fontSize: 13, fontWeight: '600', marginBottom: 8 },
  success: { backgroundColor: '#ecfdf5', borderRadius: 12, padding: 14, marginBottom: 12 },
  successTitle: { fontSize: 15, fontWeight: '800', color: '#047857', marginBottom: 4 },
  successText: { fontSize: 13, color: '#047857', lineHeight: 19 },
  footer: { paddingHorizontal: 20, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#f1f5f9' },
  primary: { backgroundColor: '#059669', borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  primaryText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.6 },
});
