// components/DemandeCard.js
// Carte d'une demande de rendez-vous du délégué : statut, RDV fixé ou motif de refus,
// message, dates, et bouton d'annulation tant qu'elle est en attente.
// Utilisée dans « Mes demandes » et dans la fiche d'un médecin (onglet « Demander un RDV »).
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { DAYS_FR, MONTHS_FR } from '../services/dateUtils';

export const STATUTS_DEMANDE = {
  EN_ATTENTE: { libelle: 'En attente', couleur: '#ea580c', fond: '#fff7ed' },
  ACCEPTEE: { libelle: 'Acceptée', couleur: '#047857', fond: '#ecfdf5' },
  REFUSEE: { libelle: 'Refusée', couleur: '#dc2626', fond: '#fef2f2' },
  ANNULEE: { libelle: 'Annulée', couleur: '#64748b', fond: '#f1f5f9' },
};

const fr = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

function jourLong(iso) {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00');
  return `${DAYS_FR[d.getDay()]} ${d.getDate()} ${MONTHS_FR[d.getMonth()]}`;
}

function periode(d) {
  if (d.dateSouhaiteeDebut && d.dateSouhaiteeFin) return `du ${fr(d.dateSouhaiteeDebut)} au ${fr(d.dateSouhaiteeFin)}`;
  if (d.dateSouhaiteeDebut) return `à partir du ${fr(d.dateSouhaiteeDebut)}`;
  if (d.dateSouhaiteeFin) return `avant le ${fr(d.dateSouhaiteeFin)}`;
  return '';
}

function dateHeure(isoDateTime) {
  if (!isoDateTime) return '';
  const d = new Date(isoDateTime);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} à ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function dateCourte(isoDateTime) {
  return dateHeure(isoDateTime).split(' à ')[0];
}

/**
 * @param {{ demande, afficherMedecin?: boolean, enCours?: boolean, onAnnuler?: (d) => void, onVoirCalendrier?: () => void }} props
 */
export default function DemandeCard({ demande: d, afficherMedecin = true, enCours = false, onAnnuler, onVoirCalendrier }) {
  const s = STATUTS_DEMANDE[d.statut] ?? STATUTS_DEMANDE.EN_ATTENTE;
  return (
    <View style={[styles.card, { borderLeftColor: s.couleur }]}>
      <View style={styles.cardHead}>
        <View style={styles.flex}>
          {afficherMedecin ? (
            <>
              <Text style={styles.medecin} numberOfLines={1}>Dr. {d.medecinPrenom} {d.medecinNom}</Text>
              {d.medecinSpecialite ? <Text style={styles.sub}>{d.medecinSpecialite}</Text> : null}
            </>
          ) : (
            <Text style={styles.medecin}>Demande du {dateCourte(d.createdAt)}</Text>
          )}
        </View>
        <View style={[styles.badge, { backgroundColor: s.fond }]}>
          <Text style={[styles.badgeText, { color: s.couleur }]}>{s.libelle}</Text>
        </View>
      </View>

      {d.statut === 'ACCEPTEE' && d.dateRendezVous ? (
        <TouchableOpacity
          style={styles.rdv}
          onPress={onVoirCalendrier}
          disabled={!onVoirCalendrier}
          activeOpacity={0.7}
        >
          <Text style={styles.rdvText}>
            📅 RDV {jourLong(d.dateRendezVous)} à {d.heureDebut?.slice(0, 5)}
          </Text>
          {onVoirCalendrier ? <Text style={styles.rdvLink}>Voir mon calendrier ›</Text> : null}
        </TouchableOpacity>
      ) : null}

      {d.statut === 'REFUSEE' ? (
        <Text style={styles.refus}>
          {d.motifRefus ? `Motif : « ${d.motifRefus} »` : 'Le médecin a décliné la demande.'}
        </Text>
      ) : null}

      {d.message ? <Text style={styles.message}>« {d.message} »</Text> : null}

      <Text style={styles.meta}>Envoyée le {dateHeure(d.createdAt)}</Text>
      {periode(d) ? <Text style={styles.meta}>Souhaitée {periode(d)}</Text> : null}
      {d.preferenceMoment && d.preferenceMoment !== 'INDIFFERENT' ? (
        <Text style={styles.meta}>Préférence : {d.preferenceMomentLibelle}</Text>
      ) : null}

      {d.statut === 'EN_ATTENTE' && onAnnuler ? (
        <TouchableOpacity
          style={[styles.cancelBtn, enCours && styles.disabled]}
          onPress={() => onAnnuler(d)}
          disabled={enCours}
          activeOpacity={0.8}
        >
          {enCours ? <ActivityIndicator color="#dc2626" /> : <Text style={styles.cancelText}>Annuler la demande</Text>}
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: {
    backgroundColor: '#ffffff', borderRadius: 14, borderWidth: 1, borderColor: '#f1f5f9', borderLeftWidth: 4,
    padding: 14, marginBottom: 10,
  },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  medecin: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  sub: { fontSize: 12.5, color: '#64748b', marginTop: 2 },
  badge: { borderRadius: 10, paddingHorizontal: 9, paddingVertical: 3 },
  badgeText: { fontSize: 11, fontWeight: '800' },
  rdv: { marginTop: 10, backgroundColor: '#ecfdf5', borderRadius: 10, padding: 10 },
  rdvText: { fontSize: 13.5, fontWeight: '700', color: '#047857' },
  rdvLink: { fontSize: 12.5, color: '#059669', marginTop: 3, fontWeight: '600' },
  refus: { marginTop: 10, backgroundColor: '#fef2f2', color: '#dc2626', borderRadius: 10, padding: 10, fontSize: 13 },
  message: { marginTop: 10, fontSize: 13.5, color: '#475569', fontStyle: 'italic', lineHeight: 19 },
  meta: { marginTop: 6, fontSize: 12, color: '#94a3b8' },
  cancelBtn: {
    marginTop: 12, alignSelf: 'flex-end', borderWidth: 1.5, borderColor: '#fecaca', borderRadius: 10,
    paddingVertical: 8, paddingHorizontal: 14, alignItems: 'center',
  },
  cancelText: { color: '#dc2626', fontSize: 13, fontWeight: '700' },
  disabled: { opacity: 0.6 },
});
