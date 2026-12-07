import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { colors, space } from './theme';
import { Input } from './ui';

/** Edit a list of tags: current tags as removable chips, a field to add one, and one-tap suggestions. */
export function TagEditor({ tags, suggestions, onChange }: { tags: string[]; suggestions: string[]; onChange: (tags: string[]) => void }) {
  const [text, setText] = useState('');
  const has = (t: string) => tags.some((x) => x.toLowerCase() === t.toLowerCase());
  const add = (t: string) => {
    const v = t.trim();
    setText('');
    if (v && !has(v)) onChange([...tags, v]);
  };
  const rest = suggestions.filter((s) => !has(s));
  return (
    <View>
      {tags.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: space.sm }}>
          {tags.map((t) => (
            <Pressable
              key={t}
              onPress={() => onChange(tags.filter((x) => x !== t))}
              accessibilityLabel={`Remove tag ${t}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.accent, marginRight: 6, marginBottom: 6 }}
            >
              <Text style={{ color: '#fff', fontWeight: '600', fontSize: 13 }}>{t}</Text>
              <Ionicons name="close" size={14} color="#fff" />
            </Pressable>
          ))}
        </View>
      )}
      <Input
        value={text}
        onChangeText={(v) => (v.endsWith(',') ? add(v.slice(0, -1)) : setText(v))}
        onSubmitEditing={() => add(text)}
        onBlur={() => add(text)}
        placeholder="Add a tag, e.g. Legs, Week A, Travel"
        returnKeyType="done"
        submitBehavior="submit"
      />
      {rest.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: space.sm }}>
          {rest.map((t) => (
            <Pressable
              key={t}
              onPress={() => add(t)}
              style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: '#E9EAEE', marginRight: 6, marginBottom: 6 }}
            >
              <Text style={{ fontSize: 13, fontWeight: '600', color: colors.text }}>+ {t}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}
