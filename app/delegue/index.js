// app/delegue/index.js
import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, ActivityIndicator, Modal, TouchableOpacity, ScrollView } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  rechercherMedecinsReserverRdv, rechercherMedecinsDemanderRdv, getCreneauxMedecin, reserverRendezVous,
  getSpecialites, getRegions, getMesDemandesRdv, annulerDemandeRdv,
} from '../../services/api';
import DemandeRdvModal from '../../components/DemandeRdvModal';
import DemandeCard from '../../components/DemandeCard';
import { useAuth } from '../../context/AuthContext';
import DoctorCard from '../../components/DoctorCard';
import FilterSection from '../../components/FilterSection';
import RefreshButton from '../../components/RefreshButton';
import useConfirmModal from '../../hooks/useConfirmModal';
import { toISODate } from '../../services/dateUtils';

const MONTHS_FR = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
];

// Format a YYYY-MM-DD string as "22 Juillet 2026"
const formatFriendlyDate = (dateStr) => {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const year = parts[0];
  const monthIdx = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);
  return `${day} ${MONTHS_FR[monthIdx]} ${year}`;
};

const getTodayString = () => toISODate(new Date());

// The visit date is mandatory: clicking a doctor needs to know which day's
// slots to show, so the filter always carries a concrete date (defaults to today).
const EMPTY_FILTERS = {
  nom: '',
  specialite: [],
  regionId: '',
  dateDebut: getTodayString(),
  dateFin: getTodayString(),
  heureDebut: '08:00',
  heureFin: '17:00'
};

export default function DoctorSearchScreen() {
  const { delegueId } = useAuth();
  const [doctors, setDoctors] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [selectedDoctor, setSelectedDoctor] = useState(null);
  const [slots, setSlots] = useState([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [booking, setBooking] = useState(false);
  const [specialites, setSpecialites] = useState([]);
  const [regions, setRegions] = useState([]);
  // Onglet actif :
  // 'reserver-rdv' : le délégué choisit un créneau déjà publié par le médecin (RDV confirmé immédiatement)
  // 'demander-rdv' : le délégué envoie une demande, le médecin fixe lui-même la date et l'heure
  const [modeRdv, setModeRdv] = useState('reserver-rdv');
  const [demandeMedecin, setDemandeMedecin] = useState(null);
  // Onglet « Demander un RDV » : médecin ouvert et demandes du délégué auprès de lui
  const [medecinDemandes, setMedecinDemandes] = useState(null);
  const [demandesMedecin, setDemandesMedecin] = useState([]);
  const [demandesLoading, setDemandesLoading] = useState(false);
  const [annulationEnCours, setAnnulationEnCours] = useState(null);
  const { confirm, notify, modal } = useConfirmModal();
  // Ouverture directe sur un onglet depuis un autre écran (ex. « Mes demandes »)
  const params = useLocalSearchParams();

  const fetchDoctors = useCallback(async (filterValues, mode = 'reserver-rdv') => {
    setLoading(true);
    try {
      const results = mode === 'demander-rdv'
        ? await rechercherMedecinsDemanderRdv(filterValues)
        : await rechercherMedecinsReserverRdv(filterValues);
      setDoctors(results);
    } catch (error) {
      console.error('Error fetching doctors:', error);
      notify({ title: 'Erreur', message: error.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, []);

  // Load the initial, unfiltered list once. Filters are only applied when
  // the user presses "Appliquer les filtres" (see handleApply below).
  // Run in a microtask to avoid calling setState synchronously within the effect body.
  useEffect(() => {
    Promise.resolve().then(() => fetchDoctors(EMPTY_FILTERS));
  }, [fetchDoctors]);

  // « Mes demandes » ouvre cet écran avec modeRdv=demander-rdv (t change à chaque clic)
  useEffect(() => {
    const mode = params.modeRdv;
    if (mode !== 'demander-rdv' && mode !== 'reserver-rdv') return;
    // Microtâche : évite un setState synchrone dans le corps de l'effet
    Promise.resolve().then(() => {
      setModeRdv(mode);
      setSelectedDoctor(null);
      setMedecinDemandes(null);
      fetchDoctors(filters, mode);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.modeRdv, params.t]);

  useEffect(() => {
    getSpecialites().then(setSpecialites).catch(() => {});
  }, []);

  useEffect(() => {
    getRegions().then(setRegions).catch(() => {});
  }, []);

  const handleFilterChange = (key, value) => {
    setFilters(prev => ({
      ...prev,
      [key]: value
    }));
  };

  const handleApply = () => {
    fetchDoctors(filters, modeRdv);
  };

  const handleResetFilters = () => {
    setFilters(EMPTY_FILTERS);
    fetchDoctors(EMPTY_FILTERS, modeRdv);
  };

  const changerModeRdv = (nouveau) => {
    if (nouveau === modeRdv) return;
    setModeRdv(nouveau);
    fetchDoctors(filters, nouveau);
  };

  const ouvrirDemande = (doctor) => {
    setDemandeMedecin({
      id: doctor.id,
      nom: doctor.nom,
      prenom: doctor.prenom,
      specialite: specialites.find((s) => s.valeur === doctor.specialite)?.libelle ?? doctor.specialite,
    });
  };

  // Show the doctor's available slots for the currently chosen visit date
  const loadSlots = (doctor) => {
    setSlotsLoading(true);
    getCreneauxMedecin(doctor.id, filters.dateDebut, filters.dateFin || filters.dateDebut)
      .then((creneaux) => setSlots(
        creneaux
          .filter((c) => c.statut === 'DISPONIBLE')
          .sort((a, b) => (a.date + a.heureDebut).localeCompare(b.date + b.heureDebut))
      ))
      .catch((error) => {
        console.error('Error fetching doctor slots:', error);
        setSlots([]);
      })
      .finally(() => setSlotsLoading(false));
  };

  const chargerDemandesMedecin = async (doctor) => {
    setDemandesLoading(true);
    setDemandesMedecin([]);
    try {
      const data = await getMesDemandesRdv();
      setDemandesMedecin(
        (Array.isArray(data) ? data : [])
          .filter((d) => d.medecinId === doctor.id)
          .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
      );
    } catch (error) {
      notify({ title: 'Erreur', message: error.message || 'Impossible de charger vos demandes.', variant: 'error' });
    } finally {
      setDemandesLoading(false);
    }
  };

  const handleDoctorPress = (doctor) => {
    // Onglet « Demander un RDV » : on affiche les demandes du délégué, pas les créneaux
    if (modeRdv === 'demander-rdv') {
      setMedecinDemandes(doctor);
      chargerDemandesMedecin(doctor);
      return;
    }
    setSelectedDoctor(doctor);
    loadSlots(doctor);
  };

  const fermerMedecinDemandes = () => {
    setMedecinDemandes(null);
    setDemandesMedecin([]);
  };

  // Nouvelle demande envoyée : ajoutée en tête de la liste du médecin ouvert
  const onDemandeEnvoyee = (demande) => {
    if (medecinDemandes && demande?.medecinId === medecinDemandes.id) {
      setDemandesMedecin((prev) => [demande, ...prev]);
    }
  };

  const annulerDemande = async (d) => {
    const ok = await confirm({
      title: 'Annuler la demande ?',
      message: `Retirer votre demande auprès du Dr ${d.medecinPrenom} ${d.medecinNom} ?`,
      variant: 'question',
      confirmText: 'Annuler la demande',
      cancelText: 'Garder',
    });
    if (!ok) return;
    setAnnulationEnCours(d.id);
    try {
      const maj = await annulerDemandeRdv(d.id);
      setDemandesMedecin((prev) => prev.map((x) => (x.id === maj.id ? maj : x)));
    } catch (error) {
      notify({ title: 'Erreur', message: error.message, variant: 'error' });
    } finally {
      setAnnulationEnCours(null);
    }
  };

  const demandeEnAttente = demandesMedecin.some((d) => d.statut === 'EN_ATTENTE');

  const handleCloseSlots = () => {
    setSelectedDoctor(null);
    setSlots([]);
  };

  const handleBookSlot = async (creneau) => {
    const ok = await confirm({
      title: 'Réserver ce créneau ?',
      message: `${selectedDoctor?.nom} — ${formatFriendlyDate(creneau.date)} à ${creneau.heureDebut}`,
      variant: 'question',
      confirmText: 'Réserver',
      cancelText: 'Annuler',
    });
    if (!ok) return;

    setBooking(true);
    try {
      await reserverRendezVous({ creneauId: creneau.id, delegueId, medecinId: selectedDoctor.id });
      handleCloseSlots();
      notify({
        title: 'Rendez-vous réservé',
        message: `Créneau du ${creneau.date} à ${creneau.heureDebut} confirmé.`,
        variant: 'success',
      });
    } catch (error) {
      notify({ title: 'Réservation impossible', message: error.message, variant: 'error' });
      loadSlots(selectedDoctor);
    } finally {
      setBooking(false);
    }
  };

  // Count active filters (ignoring empty strings and empty arrays).
  // Onglet « Demander un RDV » : seuls nom, spécialité et région comptent.
  const filtresUtiles = modeRdv === 'demander-rdv'
    ? [filters.nom, filters.specialite, filters.regionId]
    : Object.values(filters);
  const activeFiltersCount = filtresUtiles.filter(
    val => (Array.isArray(val) ? val.length > 0 : val !== '')
  ).length;

  // La date ne compte que dans l'onglet « Réserver un RDV »
  const isPastDate = modeRdv === 'reserver-rdv' && filters.dateDebut < getTodayString();

  return (
    <View style={styles.container}>
      {/* Results Header */}
      <View style={styles.filtersToggleHeader}>
        <View style={styles.headerTitleContainer}>
          <Text style={styles.resultsCount}>
            {doctors.length} médecin{doctors.length > 1 ? 's' : ''} trouvé{doctors.length > 1 ? 's' : ''}
          </Text>
          {activeFiltersCount > 0 && (
            <View style={styles.activeFiltersIndicator}>
              <Text style={styles.activeFiltersIndicatorText}>{activeFiltersCount} actif{activeFiltersCount > 1 ? 's' : ''}</Text>
            </View>
          )}
        </View>
        <RefreshButton onPress={() => fetchDoctors(filters, modeRdv)} loading={loading} />
      </View>

      {/* Mode : réserver un RDV (créneau publié par le médecin) / demander un RDV (le médecin fixe le créneau) */}
      <View style={styles.modeBar}>
        {[
          { cle: 'reserver-rdv', libelle: '📅 Réserver un RDV' },
          { cle: 'demander-rdv', libelle: '📨 Demander un RDV' },
        ].map((m, i) => (
          <TouchableOpacity
            key={m.cle}
            style={[styles.modeBtn, i > 0 && styles.modeBtnBorder, modeRdv === m.cle && styles.modeBtnActive]}
            onPress={() => changerModeRdv(m.cle)}
            activeOpacity={0.8}
          >
            <Text style={[styles.modeBtnText, modeRdv === m.cle && styles.modeBtnTextActive]}>{m.libelle}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={styles.modeHint}>
        {modeRdv === 'reserver-rdv'
          ? 'Choisissez un créneau déjà publié par le médecin : rendez-vous confirmé immédiatement.'
          : 'Envoyez une demande au médecin : il fixera lui-même la date et l’heure.'}
      </Text>

      {/* Doctors List - the filter section scrolls together with the results
          as the FlatList's header, so expanding it never clips the list */}
      <FlatList
        style={styles.list}
        data={isPastDate || loading ? [] : doctors}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <DoctorCard
            doctor={item}
            onPress={() => handleDoctorPress(item)}
          />
        )}
        contentContainerStyle={styles.listContainer}
        ListHeaderComponent={
          <FilterSection
            filters={filters}
            onFilterChange={handleFilterChange}
            onReset={handleResetFilters}
            onApply={handleApply}
            specialites={specialites}
            regions={regions}
            afficherPeriode={modeRdv === 'reserver-rdv'}
          />
        }
        ListEmptyComponent={
          isPastDate ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyEmoji}>📅</Text>
              <Text style={styles.emptyTitle}>Cette date est déjà passée</Text>
              <Text style={styles.emptySubtitle}>Choisissez une autre date pour pouvoir réserver un rendez-vous.</Text>
            </View>
          ) : loading ? (
            <View style={styles.centered}>
              <ActivityIndicator size="large" color="#059669" />
              <Text style={styles.loadingText}>Chargement des médecins...</Text>
            </View>
          ) : (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyEmoji}>🔎</Text>
              <Text style={styles.emptyTitle}>Aucun médecin trouvé</Text>
              <Text style={styles.emptySubtitle}>Essayez de modifier ou réinitialiser vos filtres de recherche.</Text>
            </View>
          )
        }
      />

      {/* Doctor Slots Modal */}
      <Modal
        visible={selectedDoctor !== null}
        transparent
        animationType="fade"
        onRequestClose={handleCloseSlots}
      >
        <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1} onPress={handleCloseSlots}>
          <TouchableOpacity activeOpacity={1} onPress={() => {}} style={styles.slotsCard}>
            <Text style={styles.slotsDoctorName}>{selectedDoctor?.nom}</Text>
            <Text style={styles.slotsDate}>
              {filters.dateDebut === filters.dateFin
                ? formatFriendlyDate(filters.dateDebut)
                : `${formatFriendlyDate(filters.dateDebut)} → ${formatFriendlyDate(filters.dateFin)}`}
            </Text>

            {slotsLoading ? (
              <ActivityIndicator size="small" color="#059669" style={styles.slotsLoading} />
            ) : slots.length > 0 ? (
              <FlatList
                data={[...new Set(slots.map((s) => s.date))]}
                keyExtractor={(d) => d}
                style={styles.slotsList}
                renderItem={({ item: day }) => (
                  <View style={styles.slotDayGroup}>
                    {filters.dateDebut !== filters.dateFin && (
                      <Text style={styles.slotDayLabel}>{formatFriendlyDate(day)}</Text>
                    )}
                    <View style={styles.slotsGrid}>
                      {slots.filter((s) => s.date === day).map((slot) => (
                        <TouchableOpacity
                          key={slot.id}
                          style={styles.slotChip}
                          onPress={() => handleBookSlot(slot)}
                          disabled={booking}
                          activeOpacity={0.7}
                        >
                          <Text style={styles.slotChipText}>{slot.heureDebut}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                )}
              />
            ) : (
              <Text style={styles.slotsEmptyText}>Aucun créneau disponible sur cette période.</Text>
            )}
            {booking && <ActivityIndicator size="small" color="#059669" style={styles.slotsLoading} />}

            <TouchableOpacity style={styles.modalCloseButton} onPress={handleCloseSlots} activeOpacity={0.8}>
              <Text style={styles.modalCloseButtonText}>Fermer</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Onglet « Demander un RDV » : fiche du médecin avec mes demandes auprès de lui.
          Masquée pendant que le formulaire de demande est ouvert, puis réaffichée à jour. */}
      <Modal
        visible={medecinDemandes !== null && demandeMedecin === null}
        transparent
        animationType="fade"
        onRequestClose={fermerMedecinDemandes}
      >
        <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1} onPress={fermerMedecinDemandes}>
          <TouchableOpacity activeOpacity={1} onPress={() => {}} style={styles.demandesCard}>
            <Text style={styles.slotsDoctorName} numberOfLines={1}>
              Dr. {medecinDemandes?.prenom} {medecinDemandes?.nom}
            </Text>
            {medecinDemandes?.specialite ? (
              <Text style={styles.slotsDate}>
                {specialites.find((s) => s.valeur === medecinDemandes.specialite)?.libelle ?? medecinDemandes.specialite}
              </Text>
            ) : null}

            <View style={styles.demandesHead}>
              <Text style={styles.demandesTitle}>Mes demandes</Text>
              <TouchableOpacity style={styles.demanderBtn} onPress={() => ouvrirDemande(medecinDemandes)} activeOpacity={0.8}>
                <Text style={styles.demanderBtnText}>📨 Demander un rendez-vous</Text>
              </TouchableOpacity>
            </View>

            {demandeEnAttente ? (
              <Text style={styles.warning}>Vous avez déjà une demande en attente auprès de ce médecin.</Text>
            ) : null}

            {demandesLoading ? (
              <ActivityIndicator size="small" color="#059669" style={styles.slotsLoading} />
            ) : demandesMedecin.length === 0 ? (
              <Text style={styles.slotsEmptyText}>Vous n’avez encore envoyé aucune demande à ce médecin.</Text>
            ) : (
              <ScrollView style={styles.demandesList}>
                {demandesMedecin.map((d) => (
                  <DemandeCard
                    key={d.id}
                    demande={d}
                    afficherMedecin={false}
                    enCours={annulationEnCours === d.id}
                    onAnnuler={annulerDemande}
                    onVoirCalendrier={() => { fermerMedecinDemandes(); router.push('/delegue/calendar'); }}
                  />
                ))}
              </ScrollView>
            )}

            <TouchableOpacity style={styles.modalCloseButton} onPress={fermerMedecinDemandes} activeOpacity={0.8}>
              <Text style={styles.modalCloseButtonText}>Fermer</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      <DemandeRdvModal
        visible={demandeMedecin !== null}
        medecin={demandeMedecin}
        onClose={() => setDemandeMedecin(null)}
        onSent={onDemandeEnvoyee}
      />

      {modal}
    </View>
  );
}

const styles = StyleSheet.create({
  modeBar: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 10,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#ffffff',
  },
  modeBtn: { flex: 1, paddingVertical: 10, alignItems: 'center' },
  modeBtnBorder: { borderLeftWidth: 1.5, borderLeftColor: '#e2e8f0' },
  modeBtnActive: { backgroundColor: '#059669' },
  modeBtnText: { fontSize: 13, fontWeight: '700', color: '#475569' },
  modeBtnTextActive: { color: '#ffffff' },
  modeHint: { marginHorizontal: 16, marginTop: 8, fontSize: 12.5, color: '#047857', lineHeight: 18 },
  // Fiche médecin, onglet « Demander un RDV »
  demandesCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 16,
    margin: 16,
    width: '92%',
    maxHeight: '85%',
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  demandesHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  demandesTitle: { fontSize: 14, fontWeight: '700', color: '#334155' },
  demanderBtn: { marginLeft: 'auto', backgroundColor: '#059669', borderRadius: 8, paddingVertical: 8, paddingHorizontal: 12 },
  demanderBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
  warning: {
    backgroundColor: '#fff7ed',
    color: '#c2410c',
    borderRadius: 10,
    padding: 10,
    fontSize: 12.5,
    marginBottom: 10,
  },
  demandesList: { flexGrow: 0 },
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  filtersToggleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  headerTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  resultsCount: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748b',
  },
  activeFiltersIndicator: {
    backgroundColor: '#ecfdf5',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#d1fae5',
  },
  activeFiltersIndicatorText: {
    fontSize: 11,
    color: '#065f46',
    fontWeight: '700',
  },
  list: {
    flex: 1,
  },
  listContainer: {
    paddingBottom: 24,
    paddingTop: 8,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: '#64748b',
    fontWeight: '500',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    marginTop: 40,
  },
  emptyEmoji: {
    fontSize: 48,
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 14,
    color: '#94a3b8',
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 260,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  slotsCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 20,
    margin: 16,
    width: '85%',
    shadowColor: '#1e293b',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  slotsDoctorName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0f172a',
    textAlign: 'center',
  },
  slotsDate: {
    fontSize: 13,
    color: '#64748b',
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 2,
    marginBottom: 16,
  },
  slotsList: {
    maxHeight: 350,
  },
  slotDayGroup: {
    marginBottom: 12,
  },
  slotDayLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 8,
  },
  slotsLoading: {
    marginVertical: 20,
  },
  slotsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
  },
  slotChip: {
    backgroundColor: '#ecfdf5',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#d1fae5',
  },
  slotChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#065f46',
  },
  slotsEmptyText: {
    fontSize: 14,
    color: '#94a3b8',
    textAlign: 'center',
    marginVertical: 12,
  },
  modalCloseButton: {
    marginTop: 18,
    backgroundColor: '#059669',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  modalCloseButtonText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 14,
  },
});
