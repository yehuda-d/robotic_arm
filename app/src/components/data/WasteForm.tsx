import * as ImagePicker from 'expo-image-picker';
import { Camera, ImageIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import type { WasteType } from '@shared/protocol';

import { BinIcon } from '@/components/brand/BinIcon';
import { Button } from '@/components/ui/Button';
import { absoluteUrl, api, messageOf } from '@/lib/api';
import { useConnection } from '@/lib/connection';
import { binColors, colors, radius, space, type } from '@/theme/tokens';

import { ConfirmSheet } from './ConfirmSheet';
import { Field, Input } from './Field';
import { FormLoading, FormNotFound } from './FormStatus';

const DENIED = {
  camera: 'אין הרשאה למצלמה. אפשר לאשר בהגדרות המכשיר.',
  gallery: 'אין הרשאה לגלריה. אפשר לאשר בהגדרות המכשיר.',
} as const;

export interface WasteFormProps {
  id?: number;
  onDone: () => void;
}

/** Add / edit a waste type: photo, name and the bin it goes to. */
export function WasteForm({ id, onDone }: WasteFormProps) {
  const [loaded, setLoaded] = useState<{ id: number; item: WasteType | null } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (id == null) return;
    let live = true;
    api
      .wasteTypes()
      .then((all) => live && setLoaded({ id, item: all.find((x) => x.id === id) ?? null }))
      .catch((e) => live && setLoadError(messageOf(e)));
    return () => {
      live = false;
    };
  }, [id]);

  if (id == null) return <WasteFields onDone={onDone} />;
  if (loadError != null) return <Text style={styles.error}>{loadError}</Text>;
  if (loaded?.id !== id) return <FormLoading />;
  if (!loaded.item) return <FormNotFound title="סוג הפסולת לא נמצא" />;
  return <WasteFields key={id} initial={loaded.item} onDone={onDone} />;
}

function WasteFields({ initial, onDone }: { initial?: WasteType; onDone: () => void }) {
  const bins = useConnection((s) => s.bins);
  const [name, setName] = useState(initial?.name ?? '');
  const [binId, setBinId] = useState<number | null>(initial?.binId ?? null);
  const savedPhoto = initial?.photoUrl ?? null;
  const [newPhoto, setNewPhoto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const originalName = initial?.name ?? '';
  // Set once a create succeeded, so a retry after a failed photo upload updates instead of duplicating.
  const [createdId, setCreatedId] = useState<number | null>(null);
  const id = initial?.id ?? createdId ?? undefined;

  const effectiveBin = binId ?? (initial ? null : (bins[0]?.id ?? null));
  const photoUri = newPhoto ?? absoluteUrl(savedPhoto);

  const pick = async (source: 'camera' | 'gallery') => {
    setError(null);
    const perm =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError(DENIED[source]);
      return;
    }
    const opts = { mediaTypes: ['images'] as ImagePicker.MediaType[], quality: 0.7, allowsEditing: true, aspect: [1, 1] as [number, number] };
    const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (!res.canceled && res.assets[0]) setNewPhoto(res.assets[0].uri);
  };

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setError('יש להזין שם לפסולת');
    if (effectiveBin == null) return setError('יש לבחור פח');
    setBusy(true);
    setError(null);
    try {
      const saved =
        id == null
          ? await api.createWasteType({ name: trimmed, binId: effectiveBin })
          : await api.updateWasteType(id, { name: trimmed, binId: effectiveBin });
      setCreatedId(saved.id);
      if (newPhoto) await api.uploadPhoto(saved.id, newPhoto);
      onDone();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  const remove = async () => {
    if (id == null) return;
    setBusy(true);
    try {
      await api.deleteWasteType(id);
      onDone();
    } catch (e) {
      setConfirming(false);
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <View style={styles.form}>
      <View style={styles.photoRow}>
        <View style={styles.photo}>
          {photoUri ? (
            <Image source={{ uri: photoUri }} style={styles.photoImg} accessibilityLabel="תמונת הפסולת" />
          ) : (
            <BinIcon size={48} color={bins.find((b) => b.id === effectiveBin)?.color ?? binColors.grey} />
          )}
        </View>
        <View style={styles.photoActions}>
          <Button label="צלם" variant="secondary" icon={(c) => <Camera size={20} color={c} />} onPress={() => pick('camera')} />
          <Button label="בחר מהגלריה" variant="secondary" icon={(c) => <ImageIcon size={20} color={c} />} onPress={() => pick('gallery')} />
        </View>
      </View>

      <Field label="שם הפסולת">
        <Input value={name} onChangeText={setName} placeholder="שם הפסולת" accessibilityLabel="שם הפסולת" />
      </Field>

      <Field label="פח">
        {bins.length === 0 ? (
          <Text style={styles.hint}>אין פחים. יש להוסיף פח קודם.</Text>
        ) : (
          <View style={styles.chips}>
            {bins.map((b) => {
              const selected = b.id === effectiveBin;
              return (
                <Pressable
                  key={b.id}
                  onPress={() => setBinId(b.id)}
                  accessibilityRole="radio"
                  accessibilityLabel={b.name}
                  accessibilityState={{ selected }}
                  style={[styles.chip, selected && styles.chipSelected]}
                >
                  <View style={[styles.dot, { backgroundColor: b.color }]} />
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{b.name}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </Field>

      {error != null && (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      )}

      <Button label="שמירה" onPress={save} disabled={busy} />
      {initial && <Button label="מחיקה" variant="secondary" onPress={() => setConfirming(true)} disabled={busy} />}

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
  photoRow: { flexDirection: 'row', gap: space.m, alignItems: 'center' },
  photo: {
    width: 96,
    height: 96,
    borderRadius: radius.control,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  photoImg: { width: '100%', height: '100%' },
  photoActions: { flex: 1, gap: space.s },
  hint: { fontFamily: type.family.regular, fontSize: type.size.s, color: colors.muted, textAlign: 'right' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  chip: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    paddingHorizontal: space.m,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
  chipSelected: { borderColor: colors.navy, borderWidth: 2 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  chipText: { fontFamily: type.family.regular, fontSize: type.size.s, color: colors.text },
  chipTextSelected: { fontFamily: type.family.semibold },
  error: { fontFamily: type.family.semibold, fontSize: type.size.s, color: colors.stop, textAlign: 'right' },
});
