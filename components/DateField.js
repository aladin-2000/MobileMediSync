// components/DateField.js
// Champ date « tap pour choisir » (YYYY-MM-DD ou '' si vide), basé sur le sélecteur natif :
// dialogue natif sur Android, spinner dans une petite carte sur iOS (même logique que TimePicker).
import React, { useState } from 'react';
import { Platform, View, Text, StyleSheet, TouchableOpacity, Modal } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { toISODate } from '../services/dateUtils';

function formatFr(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export default function DateField({ value, onChange, placeholder = 'Choisir une date', minimumDate, clearable = true }) {
  const [open, setOpen] = useState(false);
  const date = value ? new Date(value + 'T00:00:00') : (minimumDate ?? new Date());

  const handleChange = (event, selected) => {
    if (Platform.OS === 'android') setOpen(false);
    if (event.type !== 'dismissed' && selected) {
      onChange(toISODate(selected));
    }
  };

  return (
    <View>
      <View style={styles.row}>
        <TouchableOpacity style={styles.field} onPress={() => setOpen(true)} activeOpacity={0.7}>
          <Text style={value ? styles.value : styles.placeholder}>{value ? formatFr(value) : placeholder}</Text>
          <Text style={styles.icon}>📅</Text>
        </TouchableOpacity>
        {clearable && value ? (
          <TouchableOpacity style={styles.clear} onPress={() => onChange('')} hitSlop={8} accessibilityLabel="Effacer la date">
            <Text style={styles.clearText}>✕</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {open && Platform.OS === 'android' && (
        <DateTimePicker value={date} mode="date" display="default" minimumDate={minimumDate} onChange={handleChange} />
      )}

      {open && Platform.OS !== 'android' && (
        <Modal visible transparent animationType="fade" onRequestClose={() => setOpen(false)}>
          <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={() => setOpen(false)}>
            <TouchableOpacity activeOpacity={1} onPress={() => {}} style={styles.card}>
              <DateTimePicker value={date} mode="date" display="spinner" minimumDate={minimumDate} onChange={handleChange} />
              <TouchableOpacity style={styles.doneButton} onPress={() => setOpen(false)} activeOpacity={0.8}>
                <Text style={styles.doneButtonText}>OK</Text>
              </TouchableOpacity>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  field: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#ffffff', borderWidth: 1.5, borderColor: '#e2e8f0', borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 11,
  },
  value: { fontSize: 15, color: '#0f172a', fontWeight: '600' },
  placeholder: { fontSize: 15, color: '#94a3b8' },
  icon: { fontSize: 15 },
  clear: { padding: 6 },
  clearText: { fontSize: 15, color: '#94a3b8', fontWeight: '700' },
  backdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.5)', justifyContent: 'center', alignItems: 'center' },
  card: { backgroundColor: '#ffffff', borderRadius: 16, padding: 16, marginHorizontal: 24 },
  doneButton: { marginTop: 8, backgroundColor: '#059669', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  doneButtonText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
});
