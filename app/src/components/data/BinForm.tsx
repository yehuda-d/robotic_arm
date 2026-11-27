import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BIN_PALETTE, type Bin } from '@shared/protocol';

import { Button } from '@/components/ui/Button';
import { api, messageOf } from '@/lib/api';
import { useConnection } from '@/lib/connection';
import { colors, radius, space, type } from '@/theme/tokens';

import { ConfirmSheet } from './ConfirmSheet';
import { Field, Input } from './Field';
import { FormLoading, FormNotFound } from './FormStatus';

const DEFAULT_CAPACITY = '20';

export interface BinFormProps {
  id?: number;
  onDone: () => void;
}

const COLOR_NAMES = ['כחול', 'צהוב', 'חום', 'ירוק', 'סגול', 'אפור'] as const;

/** Add / edit a bin: name, color from the palette, capacity, empty and delete. */
export function BinForm({ id, onDone }: BinFormProps) {
  const bins = useConnection((s) => s.bins);
  if (id == null) return <BinFields onDone={onDone} />;
  const bin = bins.find((b) => b.id === id);
  if (bin) return <BinFields key={id} bin={bin} onDone={onDone} />;
  // The store fills in once the server connects; an empty list means "not loaded yet".
  return bins.length === 0 ? <FormLoading /> : <FormNotFound title="הפח לא נמצא" />;
}

function BinFields({ bin: initial, onDone }: { bin?: Bin; onDone: () => void }) {
  const id = initial?.id;
  const live = useConnection((s) => s.bins.find((b) => b.id === id));
  const bin = live ?? initial;
  const [name, setName] = useState(initial?.name ?? '');
  const [color, setColor] = useState<string>(initial?.color ?? BIN_PALETTE[0]);
  const [capacity, setCapacity] = useState(initial ? String(initial.capacity) : DEFAULT_CAPACITY);
  // The emptyBin response, valid until the live bins:update value moves on.
  const [emptied, setEmptied] = useState<{ from: number | undefined; value: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const originalName = initial?.name ?? '';

  const fill = emptied && emptied.from === bin?.fillPercent ? emptied.value : (bin?.fillPercent ?? 0);

  const save = async () => {
    const trimmed = name.trim();
    const cap = Number(capacity);
    if (!trimmed) return setError('יש להזין שם לפח');
    if (!Number.isInteger(cap) || cap < 1) return setError('הקיבולת חייבת להיות מספר שלם חיובי');
    setBusy(true);
    setError(null);
    try {
      const body = { name: trimmed, color, capacity: cap };
      if (id == null) await api.createBin(body);
      else await api.updateBin(id, body);
      onDone();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  const empty = async () => {
    if (id == null) return;
    setBusy(true);
    setError(null);
    try {
      const b = await api.emptyBin(id);
      setEmptied({ from: bin?.fillPercent, value: b.fillPercent });
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy(false);
  };

  const remove = async () => {
    if (id == null) return;
    setBusy(true);
    try {
      await api.deleteBin(id);
      onDone();
    } catch (e) {
      setConfirming(false);
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <View style={styles.form}>
      <Field label="שם">
        <Input value={name} onChangeText={setName} placeholder="שם" accessibilityLabel="שם הפח" />
      </Field>

      <Field label="צבע">
        <View style={styles.swatches}>
          {BIN_PALETTE.map((c, i) => {
            const selected = c === color;
            return (
              <Pressable
                key={c}
                testID={`swatch-${c}`}
                onPress={() => setColor(c)}
                accessibilityRole="radio"
                accessibilityLabel={`צבע ${COLOR_NAMES[i]}`}
                accessibilityState={{ selected }}
                style={[styles.swatch, { backgroundColor: c }, selected && styles.swatchSelected]}
              >
                {selected && <Check size={20} color={c === BIN_PALETTE[1] ? colors.navy : colors.card} />}
              </Pressable>
            );
          })}
        </View>
      </Field>

      <Field label="קיבולת">
        <Input
          value={capacity}
          onChangeText={setCapacity}
          keyboardType="number-pad"
          placeholder="קיבולת"
          accessibilityLabel="קיבולת הפח"
        />
      </Field>

      {id != null && (
        <View style={styles.fillRow}>
          <Text style={styles.fillText}>{`מלא ${Math.round(fill)}%`}</Text>
          <Button label="רוקן פח" variant="secondary" onPress={empty} disabled={busy} />
        </View>
      )}

      {error != null && (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      )}

      <Button label="שמירה" onPress={save} disabled={busy} />
      {id != null && <Button label="מחיקה" variant="secondary" onPress={() => setConfirming(true)} disabled={busy} />}

      <ConfirmSheet
        visible={confirming}
        title={`למחוק את ${originalName}?`}
        confirmLabel="מחיקה"
        busy={busy}
        onConfirm={remove}
        onCancel={() => setConfirming(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: space.l },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: space.m },
  swatch: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  swatchSelected: { borderWidth: 3, borderColor: colors.navy },
  fillRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.m },
  fillText: { fontFamily: type.family.semibold, fontSize: type.size.m, color: colors.text },
  error: { fontFamily: type.family.semibold, fontSize: type.size.s, color: colors.stop, textAlign: 'right' },
});
