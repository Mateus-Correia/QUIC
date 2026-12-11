import { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, View } from 'react-native';

import { Field, Row, T } from '@/components/ui';
import { searchPlaces } from '@/data/places';
import type { RidePlace } from '@/lib/driver-api';
import { radius, space, useTheme } from '@/theme';

import { Icon, type IconName } from './icon';

/**
 * Campo de lugar do motorista: digita o bairro/polo (lista curada de Florianópolis)
 * ou toca em "Escolher no mapa" e marca o ponto tocando no mapa de cima.
 */
export function PlaceField({
  label,
  value,
  onChange,
  onPickOnMap,
  picking,
  placeholder,
  icon,
  error,
  onRemove,
  removeLabel,
  testID,
}: {
  label: string;
  value: RidePlace | null;
  onChange: (p: RidePlace | null) => void;
  onPickOnMap: () => void;
  /** Este campo está esperando um toque no mapa. */
  picking?: boolean;
  placeholder?: string;
  icon: IconName;
  error?: string | null;
  onRemove?: () => void;
  removeLabel?: string;
  testID?: string;
}) {
  const { c } = useTheme();
  // null = mostrando o valor escolhido; string = o motorista está digitando.
  const [query, setQuery] = useState<string | null>(null);
  const editing = query !== null;
  const results = editing ? searchPlaces(query, 4) : [];

  const choose = (p: RidePlace) => {
    onChange(p);
    setQuery(null);
    Keyboard.dismiss();
  };

  return (
    <View style={{ gap: space.xs }}>
      <Row style={{ alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Field
            testID={testID}
            label={label}
            value={editing ? query : picking ? 'Toque no mapa…' : (value?.label ?? '')}
            placeholder={placeholder ?? 'Bairro ou lugar'}
            // Digitar não apaga o lugar escolhido: ele só muda ao tocar numa sugestão.
            onChangeText={setQuery}
            onFocus={() => setQuery(value?.label ?? '')}
            autoCorrect={false}
            returnKeyType="search"
            icon={<Icon name={icon} size={18} color={value ? c.primaryInk : c.textMuted} />}
          />
        </View>
        {onRemove && (
          <Pressable
            testID={testID ? `${testID}-remove` : undefined}
            accessibilityRole="button"
            accessibilityLabel={removeLabel ?? `Remover ${label.toLowerCase()}`}
            onPress={onRemove}
            style={({ pressed }) => [styles.iconButton, { backgroundColor: pressed ? c.border : c.surfaceAlt }]}>
            <Icon name="close" size={18} color={c.text} />
          </Pressable>
        )}
      </Row>

      {editing && (
        <View style={[styles.list, { borderColor: c.border, backgroundColor: c.surface }]}>
          {results.map((p) => (
            <Pressable
              key={p.label}
              accessibilityRole="button"
              accessibilityLabel={`${label}: ${p.label}`}
              onPress={() => choose({ lat: p.lat, lng: p.lng, label: p.label })}
              style={({ pressed }) => [styles.option, pressed && { backgroundColor: c.surfaceAlt }]}>
              <Icon name="pin" size={18} color={c.textMuted} />
              <T style={{ flex: 1 }} numberOfLines={1}>
                {p.label}
              </T>
            </Pressable>
          ))}
          {query.trim().length >= 2 && results.length === 0 && (
            <View style={styles.option}>
              <T v="caption" muted>
                Nenhum lugar com esse nome. Marque no mapa.
              </T>
            </View>
          )}
          <Pressable
            testID={testID ? `${testID}-map` : undefined}
            accessibilityRole="button"
            accessibilityLabel={`Escolher ${label.toLowerCase()} no mapa`}
            onPress={() => {
              setQuery(null);
              Keyboard.dismiss();
              onPickOnMap();
            }}
            style={({ pressed }) => [styles.option, pressed && { backgroundColor: c.surfaceAlt }]}>
            <Icon name="map" size={18} color={c.primaryInk} />
            <T color={c.primaryInk} style={{ flex: 1 }}>
              Escolher no mapa
            </T>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fechar sugestões"
            onPress={() => {
              setQuery(null);
              Keyboard.dismiss();
            }}
            style={({ pressed }) => [styles.option, pressed && { backgroundColor: c.surfaceAlt }]}>
            <Icon name="close" size={18} color={c.textMuted} />
            <T muted style={{ flex: 1 }}>
              {value ? 'Manter o lugar escolhido' : 'Fechar'}
            </T>
          </Pressable>
        </View>
      )}

      {error ? (
        <T v="caption" color={c.danger}>
          {error}
        </T>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, overflow: 'hidden' },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48, paddingHorizontal: space.md },
  iconButton: { width: 54, height: 54, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});
