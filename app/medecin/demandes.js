// app/medecin/demandes.js
// Médecin : demandes de rendez-vous reçues → fixer un créneau (date + heure) ou refuser.
import React, { useCallback, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, RefreshControl,
  Modal, ScrollView, TextInput, KeyboardAvoidingView, Platform, Pressable,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  getDemandesRecues, accepterDemandeRdv, refuserDemandeRdv,
} from '../../services/api';
import useConfirmModal from '../../hooks/useConfirmModal';
import DateField from '../../components/DateField';
import TimePicker from '../../components/TimePicker';
import { DAYS_FR, MONTHS_FR, toISODate } from '../../services/dateUtils';

const STATUTS = {
  EN_ATTENTE: { libelle: 'En attente', couleur: '#ea580c', fond: '#fff7ed' },
  ACCEPTEE: { libelle: 'Acceptée', couleur: '#047857', fond: '#ecfdf5' },
  REFUSEE: { libelle: 'Refusée', couleur: '#dc2626', fond: '#fef2f2' },
  ANNULEE: { libelle: 'Annulée', couleur: '#64748b', fond: '#f1f5f9' },
};

const fr = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const hhmm = (h) => (h ? h.slice(0, 5) : '');

function jourLong(iso) {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00');
  return `${DAYS_FR[d.getDay()]} ${d.getDate()} ${MONTHS_FR[d.getMonth()]}`;
}

/**
 * Phrase claire pour le médecin : quand le délégué souhaite son rendez-vous
 * (période et moment de la journée), ou qu'il n'a pas de préférence.
 */
function preferenceTexte(d) {
  const moment = d.preferenceMoment === 'MATIN' ? 'le matin'
    : d.preferenceMoment === 'APRES_MIDI' ? 'l’après-midi' : '';

  let dates = '';
  if (d.dateSouhaiteeDebut && d.dateSouhaiteeFin) dates = `entre le ${fr(d.dateSouhaiteeDebut)} et le ${fr(d.dateSouhaiteeFin)}`;
  else if (d.dateSouhaiteeDebut) dates = `à partir du ${fr(d.dateSouhaiteeDebut)}`;
  else if (d.dateSouhaiteeFin) dates = `avant le ${fr(d.dateSouhaiteeFin)}`;

  if (dates && moment) return `Le délégué est disponible ${dates}, de préférence ${moment}.`;
  if (dates) return `Le délégué est disponible ${dates}, à n’importe quel moment de la journée.`;
  if (moment) return `Le délégué n’a pas indiqué de dates, mais préfère un rendez-vous ${moment}.`;
  return 'Le délégué n’a indiqué aucune préférence : vous choisissez librement la date et l’heure.';
}

function dateHeure(isoDateTime) {
  if (!isoDateTime) return '';
  const d = new Date(isoDateTime);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} à ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Premier jour ouvré (lun-ven) à partir d'une date ISO, jamais dans le passé. */
function premierJourOuvre(iso) {
  const today = toISODate(new Date());
  const d = new Date((iso && iso > today ? iso : today) + 'T00:00:00');
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return toISODate(d);
}

function finCreneau(heure) {
  if (!/^\d{2}:\d{2}$/.test(heure)) return '';
  const [h, m] = heure.split(':').map(Number);
  const t = h * 60 + m + 15;
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

export default function DemandesMedecinScreen() {
  const insets = useSafeAreaInsets();
  const { notify, modal } = useConfirmModal();

  const [demandes, setDemandes] = useState([]);
  const [onglet, setOnglet] = useState('EN_ATTENTE');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Fixer un créneau
  const [demandeActive, setDemandeActive] = useState(null);
  const [fixerVisible, setFixerVisible] = useState(false);
  const [nouvelleDate, setNouvelleDate] = useState('');
  const [nouvelleHeure, setNouvelleHeure] = useState('09:00');
  const [heurePickerVisible, setHeurePickerVisible] = useState(false);
  const [fixerError, setFixerError] = useState('');
  const [saving, setSaving] = useState(false);

  // Refuser
  const [refuserVisible, setRefuserVisible] = useState(false);
  const [motif, setMotif] = useState('');
  const [refuserError, setRefuserError] = useState('');

  const charger = useCallback(async () => {
    try {
      const data = await getDemandesRecues();
      setDemandes(Array.isArray(data) ? data : []);
    } catch (err) {
      notify({ title: 'Erreur', message: err.message || 'Impossible de charger les demandes.', variant: 'error' });
    }
  }, [notify]);

  useFocusEffect(
    useCallback(() => {
      let actif = true;
      (async () => {
        await charger();
        if (actif) setLoading(false);
      })();
      return () => { actif = false; };
    }, [charger])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await charger();
    setRefreshing(false);
  };

  const enAttente = useMemo(
    () => demandes.filter((d) => d.statut === 'EN_ATTENTE').sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [demandes]
  );
  const traitees = useMemo(
    () => demandes.filter((d) => d.statut !== 'EN_ATTENTE')
      .sort((a, b) => (b.traiteeAt ?? b.createdAt).localeCompare(a.traiteeAt ?? a.createdAt)),
    [demandes]
  );
  const affichees = onglet === 'EN_ATTENTE' ? enAttente : traitees;

  const remplacer = (maj) => setDemandes((prev) => prev.map((x) => (x.id === maj.id ? maj : x)));

  // ───────────── Fixer un créneau ─────────────

  const ouvrirFixer = (d) => {
    setDemandeActive(d);
    setFixerError('');
    setNouvelleDate(premierJourOuvre(d.dateSouhaiteeDebut));
    setNouvelleHeure(d.preferenceMoment === 'APRES_MIDI' ? '14:00' : '09:00');
    setFixerVisible(true);
  };

  const nouvelleDateWeekend = (() => {
    if (!nouvelleDate) return false;
    const j = new Date(nouvelleDate + 'T00:00:00').getDay();
    return j === 0 || j === 6;
  })();

  const confirmerFixer = async () => {
    if (!demandeActive) return;
    setFixerError('');
    if (!nouvelleDate || !/^\d{2}:\d{2}$/.test(nouvelleHeure)) {
      setFixerError('Indiquez la date et l’heure de début.');
      return;
    }
    if (nouvelleDateWeekend) {
      setFixerError('Impossible de fixer un rendez-vous le samedi ou le dimanche.');
      return;
    }
    if (new Date(`${nouvelleDate}T${nouvelleHeure}`) <= new Date()) {
      setFixerError('Cette date et cette heure sont déjà passées.');
      return;
    }
    const body = { date: nouvelleDate, heureDebut: nouvelleHeure };

    setSaving(true);
    try {
      const maj = await accepterDemandeRdv(demandeActive.id, body);
      remplacer(maj);
      setFixerVisible(false);
      notify({
        title: 'Rendez-vous fixé',
        message: `${maj.deleguePrenom} ${maj.delegueNom} — ${jourLong(maj.dateRendezVous)} à ${hhmm(maj.heureDebut)}.`,
        variant: 'success',
      });
    } catch (err) {
      // Message du backend (délégué déjà occupé, créneau pris, week-end…) : la modale reste ouverte
      setFixerError(err.message || 'Erreur lors de la fixation du créneau.');
    } finally {
      setSaving(false);
    }
  };

  // ───────────── Refuser ─────────────

  const ouvrirRefuser = (d) => {
    setDemandeActive(d);
    setMotif('');
    setRefuserError('');
    setRefuserVisible(true);
  };

  const confirmerRefuser = async () => {
    if (!demandeActive) return;
    setSaving(true);
    setRefuserError('');
    try {
      const maj = await refuserDemandeRdv(demandeActive.id, motif.trim() || undefined);
      remplacer(maj);
      setRefuserVisible(false);
      notify({ title: 'Demande refusée', message: 'Le délégué a été prévenu.', variant: 'info' });
    } catch (err) {
      setRefuserError(err.message || 'Erreur lors du refus.');
    } finally {
      setSaving(false);
    }
  };

  // ───────────── Rendu ─────────────

  const renderItem = ({ item: d }) => {
    const s = STATUTS[d.statut] ?? STATUTS.EN_ATTENTE;
    return (
      <View style={[styles.card, { borderLeftColor: s.couleur }]}>
        <View style={styles.cardHead}>
          <View style={styles.flex}>
            <Text style={styles.delegue}>
              {d.deleguePrenom} {d.delegueNom}
              <Text style={[styles.laboText, !d.laboratoireNom && styles.laboTextVide]}>
                {'  Labo : '}{d.laboratoireNom || 'non renseigné'}
              </Text>
            </Text> 
            {d.delegueTelephone ? <Text style={styles.sub}>📞 {d.delegueTelephone}</Text> : null}
          </View>
          <View style={[styles.badge, { backgroundColor: s.fond }]}>
            <Text style={[styles.badgeText, { color: s.couleur }]}>{s.libelle}</Text>
          </View>
        </View>

        {/* Préférence du délégué : quand il souhaite le rendez-vous */}
        <View style={styles.preference}>
          <Text style={styles.preferenceTitre}>📅 Préférence du délégué</Text>
          <Text style={styles.preferenceTexte}>{preferenceTexte(d)}</Text>
        </View>

        {d.message ? <Text style={styles.message}>« {d.message} »</Text> : null}
        <Text style={styles.meta}>Reçue le {dateHeure(d.createdAt)}</Text>

        {d.statut === 'ACCEPTEE' && d.dateRendezVous ? (
          <Text style={styles.rdv}>📅 RDV {jourLong(d.dateRendezVous)} à {hhmm(d.heureDebut)}</Text>
        ) : null}
        {d.statut === 'REFUSEE' ? (
          <Text style={styles.refus}>Refusée{d.motifRefus ? ` — « ${d.motifRefus} »` : ''}</Text>
        ) : null}
        {d.statut === 'ANNULEE' ? <Text style={styles.annulee}>Retirée par le délégué.</Text> : null}

        {d.statut === 'EN_ATTENTE' ? (
          <View style={styles.actions}>
            <TouchableOpacity style={styles.btnSecondary} onPress={() => ouvrirRefuser(d)} activeOpacity={0.8}>
              <Text style={styles.btnSecondaryText}>Refuser</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.btnPrimary} onPress={() => ouvrirFixer(d)} activeOpacity={0.85}>
              <Text style={styles.btnPrimaryText}>Fixer un créneau</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.tabs}>
        {[
          { cle: 'EN_ATTENTE', libelle: `En attente (${enAttente.length})` },
          { cle: 'TRAITEES', libelle: `Traitées (${traitees.length})` },
        ].map((o) => (
          <TouchableOpacity
            key={o.cle}
            style={[styles.tab, onglet === o.cle && styles.tabActive]}
            onPress={() => setOnglet(o.cle)}
            activeOpacity={0.8}
          >
            <Text style={[styles.tabText, onglet === o.cle && styles.tabTextActive]}>{o.libelle}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#059669" style={styles.loading} />
      ) : (
        <FlatList
          data={affichees}
          keyExtractor={(d) => d.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#059669" />}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyEmoji}>📭</Text>
              <Text style={styles.emptyText}>
                {onglet === 'EN_ATTENTE' ? 'Aucune demande en attente.' : 'Aucune demande traitée.'}
              </Text>
            </View>
          }
        />
      )}

      {/* ───── Fixer un créneau ───── */}
      <Modal visible={fixerVisible} transparent animationType="slide" onRequestClose={() => setFixerVisible(false)}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={styles.backdrop} onPress={() => setFixerVisible(false)} />
          <View style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}>
            <View style={styles.handle} />
            <View style={styles.sheetHeader}>
              <View style={styles.flex}>
                <Text style={styles.sheetTitle}>Fixer un créneau</Text>
                {demandeActive ? (
                  <>
                    <Text style={styles.sheetSub}>
                      {demandeActive.deleguePrenom} {demandeActive.delegueNom}
                      <Text style={[styles.laboText, !demandeActive.laboratoireNom && styles.laboTextVide]}>
                        {'  Labo : '}{demandeActive.laboratoireNom || 'non renseigné'}
                      </Text>
                    </Text>
                    <Text style={styles.sheetPref}>{preferenceTexte(demandeActive)}</Text>
                  </>
                ) : null}
              </View>
              <TouchableOpacity onPress={() => setFixerVisible(false)} hitSlop={10}>
                <Text style={styles.close}>✕</Text>
              </TouchableOpacity>
            </View>

            {/* Toujours une date + une heure : un créneau libre existant à ce moment est réutilisé */}
            <ScrollView style={styles.sheetBody} keyboardShouldPersistTaps="handled">
              <Text style={styles.label}>Date</Text>
              <DateField
                value={nouvelleDate}
                onChange={setNouvelleDate}
                minimumDate={new Date()}
                clearable={false}
              />
              {nouvelleDateWeekend ? <Text style={styles.warn}>Pas de rendez-vous le week-end.</Text> : null}

              <Text style={[styles.label, styles.mt]}>Heure de début</Text>
              <TouchableOpacity style={styles.timeField} onPress={() => setHeurePickerVisible(true)} activeOpacity={0.7}>
                <Text style={styles.timeValue}>{nouvelleHeure}</Text>
                <Text>🕘</Text>
              </TouchableOpacity>
              {finCreneau(nouvelleHeure) ? (
                <Text style={styles.hint}>Fin à {finCreneau(nouvelleHeure)} (créneau de 15 min)</Text>
              ) : null}

              {fixerError ? <Text style={styles.error}>{fixerError}</Text> : null}
            </ScrollView>

            <TouchableOpacity
              style={[styles.btnPrimary, styles.sheetBtn, saving && styles.disabled]}
              onPress={confirmerFixer}
              disabled={saving}
              activeOpacity={0.85}
            >
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnPrimaryText}>Confirmer le rendez-vous</Text>}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>

        <TimePicker
          visible={heurePickerVisible}
          value={nouvelleHeure}
          onChange={setNouvelleHeure}
          onClose={() => setHeurePickerVisible(false)}
        />
      </Modal>

      {/* ───── Refuser ───── */}
      <Modal visible={refuserVisible} transparent animationType="slide" onRequestClose={() => setRefuserVisible(false)}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={styles.backdrop} onPress={() => setRefuserVisible(false)} />
          <View style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}>
            <View style={styles.handle} />
            <View style={styles.sheetHeader}>
              <View style={styles.flex}>
                <Text style={styles.sheetTitle}>Refuser la demande</Text>
                {demandeActive ? (
                  <Text style={styles.sheetSub}>{demandeActive.deleguePrenom} {demandeActive.delegueNom}</Text>
                ) : null}
              </View>
              <TouchableOpacity onPress={() => setRefuserVisible(false)} hitSlop={10}>
                <Text style={styles.close}>✕</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.sheetBody}>
              <Text style={styles.label}>Motif (optionnel)</Text>
              <TextInput
                style={styles.textarea}
                value={motif}
                onChangeText={setMotif}
                multiline
                maxLength={1000}
                textAlignVertical="top"
                placeholder="Ex. : agenda complet ce mois-ci"
                placeholderTextColor="#94a3b8"
              />
              {refuserError ? <Text style={styles.error}>{refuserError}</Text> : null}
            </View>
            <TouchableOpacity
              style={[styles.btnDanger, styles.sheetBtn, saving && styles.disabled]}
              onPress={confirmerRefuser}
              disabled={saving}
              activeOpacity={0.85}
            >
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnPrimaryText}>Refuser</Text>}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {modal}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  mt: { marginTop: 14 },
  container: { flex: 1, backgroundColor: '#f8fafc' },
  tabs: {
    flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingVertical: 10,
    backgroundColor: '#ffffff', borderBottomWidth: 1, borderBottomColor: '#f1f5f9',
  },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 20, backgroundColor: '#f1f5f9' },
  tabActive: { backgroundColor: '#059669' },
  tabText: { fontSize: 13, fontWeight: '600', color: '#475569' },
  tabTextActive: { color: '#ffffff' },
  loading: { marginTop: 40 },
  list: { padding: 16, paddingBottom: 32 },
  card: {
    backgroundColor: '#ffffff', borderRadius: 14, borderWidth: 1, borderColor: '#f1f5f9', borderLeftWidth: 4,
    padding: 14, marginBottom: 10,
  },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  delegue: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  sub: { fontSize: 12.5, color: '#64748b', marginTop: 2 },
  laboText: { fontWeight: '700', color: '#d9480f' },
  laboTextVide: { fontWeight: '500', color: '#868e96' },
  badge: { borderRadius: 10, paddingHorizontal: 9, paddingVertical: 3 },
  badgeText: { fontSize: 11, fontWeight: '800' },
  message: { marginTop: 10, fontSize: 13.5, color: '#475569', fontStyle: 'italic', lineHeight: 19 },
  meta: { marginTop: 6, fontSize: 12, color: '#94a3b8' },
  preference: { marginTop: 10, backgroundColor: '#ecfdf5', borderRadius: 10, padding: 10 },
  preferenceTitre: { fontSize: 11.5, fontWeight: '800', color: '#047857', textTransform: 'uppercase', letterSpacing: 0.3 },
  preferenceTexte: { marginTop: 4, fontSize: 13.5, color: '#065f46', lineHeight: 19 },
  rdv: { marginTop: 10, backgroundColor: '#ecfdf5', color: '#047857', borderRadius: 10, padding: 10, fontSize: 13.5, fontWeight: '700' },
  refus: { marginTop: 10, backgroundColor: '#fef2f2', color: '#dc2626', borderRadius: 10, padding: 10, fontSize: 13 },
  annulee: { marginTop: 10, backgroundColor: '#f1f5f9', color: '#64748b', borderRadius: 10, padding: 10, fontSize: 13 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  btnPrimary: { flex: 1, backgroundColor: '#059669', borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  btnPrimaryText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  btnSecondary: {
    flex: 1, borderWidth: 1.5, borderColor: '#e2e8f0', borderRadius: 12, paddingVertical: 12, alignItems: 'center',
  },
  btnSecondaryText: { color: '#475569', fontSize: 14, fontWeight: '700' },
  btnDanger: { backgroundColor: '#dc2626', borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  disabled: { opacity: 0.6 },
  empty: { alignItems: 'center', paddingTop: 48 },
  emptyEmoji: { fontSize: 40, marginBottom: 10 },
  emptyText: { fontSize: 14, color: '#94a3b8' },
  // Feuilles (modales du bas)
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(15, 23, 42, 0.45)' },
  sheet: {
    marginTop: 'auto', maxHeight: '90%', backgroundColor: '#ffffff',
    borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 8,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#e2e8f0', marginBottom: 8 },
  sheetHeader: {
    flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 20, paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: '#f1f5f9',
  },
  sheetTitle: { fontSize: 17, fontWeight: '800', color: '#0f172a' },
  sheetSub: { fontSize: 13, color: '#059669', fontWeight: '600', marginTop: 2 },
  sheetPref: { fontSize: 12.5, color: '#065f46', marginTop: 4, lineHeight: 18 },
  close: { fontSize: 18, color: '#94a3b8', paddingLeft: 12 },
  sheetBody: { paddingHorizontal: 20, paddingTop: 12 },
  sheetBtn: { marginHorizontal: 20, marginTop: 12, flex: 0 },
  label: { fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.4 },
  timeField: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#ffffff', borderWidth: 1.5, borderColor: '#e2e8f0', borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 11,
  },
  timeValue: { fontSize: 15, fontWeight: '600', color: '#0f172a' },
  hint: { fontSize: 12, color: '#94a3b8', marginTop: 6 },
  warn: { fontSize: 12, color: '#ea580c', marginTop: 6 },
  textarea: {
    minHeight: 90, backgroundColor: '#ffffff', borderWidth: 1.5, borderColor: '#e2e8f0', borderRadius: 14,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: '#0f172a',
  },
  error: { color: '#dc2626', fontSize: 13, fontWeight: '600', marginTop: 12 },
});
