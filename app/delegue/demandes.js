// app/delegue/demandes.js
// « Mes demandes » : suivi des demandes de rendez-vous envoyées sans créneau.
import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, RefreshControl, ScrollView,
} from 'react-native';
import { useFocusEffect, router } from 'expo-router';
import { getMesDemandesRdv, annulerDemandeRdv } from '../../services/api';
import useConfirmModal from '../../hooks/useConfirmModal';
import DemandeCard from '../../components/DemandeCard';

const ONGLETS = [
  { cle: 'EN_ATTENTE', libelle: 'En attente' },
  { cle: 'ACCEPTEE', libelle: 'Acceptées' },
  { cle: 'REFUSEE', libelle: 'Refusées' },
  { cle: 'ANNULEE', libelle: 'Annulées' },
  { cle: 'TOUTES', libelle: 'Toutes' },
];

export default function MesDemandesScreen() {
  const { confirm, notify, modal } = useConfirmModal();
  const [demandes, setDemandes] = useState([]);
  const [onglet, setOnglet] = useState('EN_ATTENTE');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [enCours, setEnCours] = useState(null);

  const charger = useCallback(async () => {
    try {
      const data = await getMesDemandesRdv();
      setDemandes(Array.isArray(data) ? data : []);
    } catch (err) {
      notify({ title: 'Erreur', message: err.message || 'Impossible de charger vos demandes.', variant: 'error' });
    }
  }, [notify]);

  // Recharge à chaque fois que l'écran redevient visible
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

  const annuler = async (d) => {
    const ok = await confirm({
      title: 'Annuler la demande ?',
      message: `Retirer votre demande auprès du Dr ${d.medecinPrenom} ${d.medecinNom} ?`,
      variant: 'question',
      confirmText: 'Annuler la demande',
      cancelText: 'Garder',
    });
    if (!ok) return;
    setEnCours(d.id);
    try {
      const maj = await annulerDemandeRdv(d.id);
      setDemandes((prev) => prev.map((x) => (x.id === maj.id ? maj : x)));
    } catch (err) {
      notify({ title: 'Erreur', message: err.message, variant: 'error' });
    } finally {
      setEnCours(null);
    }
  };

  // Ouvre « Recherche » directement sur l'onglet « Demander un RDV »
  // (t : force la prise en compte même si l'écran de recherche est déjà monté)
  const demanderRdv = () => {
    router.push({ pathname: '/delegue', params: { modeRdv: 'demander-rdv', t: String(Date.now()) } });
  };

  const compte = (cle) => (cle === 'TOUTES' ? demandes.length : demandes.filter((d) => d.statut === cle).length);
  const affichees = onglet === 'TOUTES' ? demandes : demandes.filter((d) => d.statut === onglet);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.demanderBtn} onPress={demanderRdv} activeOpacity={0.8}>
          <Text style={styles.demanderBtnText}>📨 Demander un rendez-vous</Text>
        </TouchableOpacity>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabsBar} contentContainerStyle={styles.tabs}>
        {ONGLETS.map((o) => (
          <TouchableOpacity
            key={o.cle}
            style={[styles.tab, onglet === o.cle && styles.tabActive]}
            onPress={() => setOnglet(o.cle)}
            activeOpacity={0.8}
          >
            <Text style={[styles.tabText, onglet === o.cle && styles.tabTextActive]}>
              {o.libelle} ({compte(o.cle)})
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {loading ? (
        <ActivityIndicator size="large" color="#059669" style={styles.loading} />
      ) : (
        <FlatList
          data={affichees}
          keyExtractor={(d) => d.id}
          renderItem={({ item }) => (
            <DemandeCard
              demande={item}
              enCours={enCours === item.id}
              onAnnuler={annuler}
              onVoirCalendrier={() => router.push('/delegue/calendar')}
            />
          )}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#059669" />}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyEmoji}>📨</Text>
              <Text style={styles.emptyText}>Aucune demande dans cette catégorie.</Text>
            </View>
          }
        />
      )}
      {modal}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  // Bouton simple et plat, aligné à droite de l'écran
  header: {
    flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 12, paddingTop: 10, paddingBottom: 4,
    backgroundColor: '#ffffff',
  },
  demanderBtn: { backgroundColor: '#059669', borderRadius: 8, paddingVertical: 9, paddingHorizontal: 14 },
  demanderBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
  tabsBar: { flexGrow: 0, backgroundColor: '#ffffff', borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  tabs: { paddingHorizontal: 12, paddingVertical: 10, gap: 8 },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: '#f1f5f9' },
  tabActive: { backgroundColor: '#059669' },
  tabText: { fontSize: 13, fontWeight: '600', color: '#475569' },
  tabTextActive: { color: '#ffffff' },
  loading: { marginTop: 40 },
  list: { padding: 16, paddingBottom: 32 },
  empty: { alignItems: 'center', paddingTop: 48 },
  emptyEmoji: { fontSize: 40, marginBottom: 10 },
  emptyText: { fontSize: 14, color: '#94a3b8' },
});
