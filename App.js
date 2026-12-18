// B2 Beruf Assistant v2 — حفظ دائم بـ SQLite
// في Expo Snack: ضيف dependency اسمها expo-sqlite، بعدين الصق هذا الملف مكان App.js وشغّله بـ Expo Go.

import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';

const SEED_WORDS = [
  { de: 'die Bewerbung', ar: 'طلب التقديم على وظيفة', example: 'Ich schreibe eine Bewerbung für diese Stelle.', category: 'Arbeit' },
  { de: 'die Erfahrung', ar: 'الخبرة', example: 'Ich habe Erfahrung mit Python und JavaScript.', category: 'Arbeit' },
  { de: 'zuverlässig', ar: 'موثوق / يُعتمد عليه', example: 'Er ist zuverlässig und pünktlich.', category: 'Eigenschaften' },
  { de: 'die Besprechung', ar: 'الاجتماع', example: 'Die Besprechung beginnt um zehn Uhr.', category: 'Büro' },
  { de: 'sich beschweren', ar: 'يشتكي', example: 'Der Kunde beschwert sich über die Lieferung.', category: 'Kunden' },
  { de: 'der Vorschlag', ar: 'الاقتراح', example: 'Ich habe einen Vorschlag für das Projekt.', category: 'Büro' },
  { de: 'die Frist', ar: 'المهلة / الموعد النهائي', example: 'Die Frist endet am Freitag.', category: 'Büro' },
  { de: 'verantwortlich für', ar: 'مسؤول عن', example: 'Ich bin verantwortlich für die Datenbank.', category: 'Arbeit' },
];

const CHECKLIST = [
  'هل بدأت بتحية مناسبة؟',
  'هل ذكرت سبب الكتابة في أول سطرين؟',
  'هل كل فقرة لها فكرة واحدة؟',
  'هل راجعت الأفعال ونهاياتها؟',
  'هل ختمت بصيغة مهذبة واسمك؟',
];

async function initDatabase(db) {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS words (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      de TEXT NOT NULL UNIQUE,
      ar TEXT NOT NULL,
      example TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Meine Wörter',
      known INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS kv (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);

  const row = await db.getFirstAsync('SELECT COUNT(*) AS count FROM words');
  if (!row || row.count === 0) {
    for (const word of SEED_WORDS) {
      await db.runAsync(
        'INSERT OR IGNORE INTO words (de, ar, example, category, known, created_at) VALUES (?, ?, ?, ?, 0, ?)',
        word.de,
        word.ar,
        word.example,
        word.category,
        Date.now()
      );
    }
  }
}

function MainApp() {
  const db = useSQLiteContext();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [screen, setScreen] = useState('home');
  const [words, setWords] = useState([]);
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizAnswer, setQuizAnswer] = useState(null);
  const [quizScore, setQuizScore] = useState(0);
  const [text, setText] = useState('');
  const [checks, setChecks] = useState({});
  const [newDe, setNewDe] = useState('');
  const [newAr, setNewAr] = useState('');
  const [newExample, setNewExample] = useState('');

  async function loadWords() {
    const rows = await db.getAllAsync(
      'SELECT id, de, ar, example, category, known FROM words ORDER BY id ASC'
    );
    setWords(rows);
  }

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        await loadWords();
        const draft = await db.getFirstAsync('SELECT value FROM kv WHERE key = ?', 'schreiben_draft');
        const savedChecks = await db.getFirstAsync('SELECT value FROM kv WHERE key = ?', 'schreiben_checks');
        if (!cancelled) {
          if (draft) setText(draft.value);
          if (savedChecks) setChecks(JSON.parse(savedChecks.value));
        }
      } catch (e) {
        if (!cancelled) setError('صار خطأ بتحميل البيانات من SQLite.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [db]);

  useEffect(() => {
    if (loading) return;
    const timer = setTimeout(() => {
      db.runAsync(
        'INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        'schreiben_draft',
        text
      ).catch(() => {});
      db.runAsync(
        'INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        'schreiben_checks',
        JSON.stringify(checks)
      ).catch(() => {});
    }, 500);
    return () => clearTimeout(timer);
  }, [db, loading, text, checks]);

  const wordCount = useMemo(
    () => text.trim().split(/\s+/).filter(Boolean).length,
    [text]
  );
  const knownCount = words.filter((w) => w.known === 1).length;
  const card = words.length ? words[cardIndex % words.length] : null;
  const quizWord = words.length ? words[quizIndex % words.length] : null;
  const quizOptions = useMemo(() => {
    if (!quizWord) return [];
    const others = words.filter((w) => w.id !== quizWord.id).slice(0, 3);
    return [quizWord, ...others].sort((a, b) => a.ar.length - b.ar.length);
  }, [words, quizWord]);

  async function nextCard(isKnown) {
    if (!card) return;
    const knownValue = isKnown ? 1 : 0;
    await db.runAsync('UPDATE words SET known = ? WHERE id = ?', knownValue, card.id);
    setWords((prev) =>
      prev.map((w) => (w.id === card.id ? { ...w, known: knownValue } : w))
    );
    setFlipped(false);
    setCardIndex((i) => (i + 1) % words.length);
  }

  function answerQuiz(option) {
    if (quizAnswer || !quizWord) return;
    setQuizAnswer(option.id);
    if (option.id === quizWord.id) setQuizScore((s) => s + 1);
  }

  function nextQuiz() {
    setQuizAnswer(null);
    setQuizIndex((i) => (i + 1) % words.length);
  }

  async function addWord() {
    if (!newDe.trim() || !newAr.trim()) return;
    await db.runAsync(
      'INSERT OR IGNORE INTO words (de, ar, example, category, known, created_at) VALUES (?, ?, ?, ?, 0, ?)',
      newDe.trim(),
      newAr.trim(),
      newExample.trim(),
      'Meine Wörter',
      Date.now()
    );
    await loadWords();
    setNewDe('');
    setNewAr('');
    setNewExample('');
    setScreen('cards');
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator size="large" />
          <Text style={styles.body}>عم حمّل كلماتك من SQLite...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>مساعد ألماني B2 Beruf</Text>
        <Text style={styles.subtitle}>
          {words.length} كلمة · بتعرف {knownCount} · نقاط الاختبار {quizScore}
        </Text>
        {!!error && <Text style={styles.error}>{error}</Text>}

        <View style={styles.tabs}>
          {[
            ['home', 'الرئيسية'],
            ['cards', 'بطاقات'],
            ['quiz', 'اختبار'],
            ['schreiben', 'Schreiben'],
            ['add', 'إضافة'],
          ].map(([key, label]) => (
            <Pressable
              key={key}
              onPress={() => setScreen(key)}
              style={[styles.tab, screen === key && styles.tabActive]}
            >
              <Text style={[styles.tabText, screen === key && styles.tabTextActive]}>{label}</Text>
            </Pressable>
          ))}
        </View>

        {screen === 'home' && (
          <View style={styles.box}>
            <Text style={styles.heading}>شو بدك تتمرن اليوم؟</Text>
            <Text style={styles.body}>
              كلماتك وتقدمك ومسودة Schreiben بينحفظوا على جهازك بـ SQLite، حتى بعد ما تسكر التطبيق.
            </Text>
            <Pressable style={styles.button} onPress={() => setScreen('cards')}>
              <Text style={styles.buttonText}>ابدأ مراجعة البطاقات</Text>
            </Pressable>
          </View>
        )}

        {screen === 'cards' && card && (
          <View>
            <Pressable style={styles.card} onPress={() => setFlipped((f) => !f)}>
              <Text style={styles.category}>{card.category}</Text>
              <Text style={styles.cardMain}>{flipped ? card.ar : card.de}</Text>
              <Text style={styles.body}>{flipped ? card.example : 'اضغط لقلب البطاقة'}</Text>
            </Pressable>
            <View style={styles.row}>
              <Pressable style={[styles.button, styles.half]} onPress={() => nextCard(false)}>
                <Text style={styles.buttonText}>لسا ما بعرفها</Text>
              </Pressable>
              <Pressable style={[styles.button, styles.half, styles.green]} onPress={() => nextCard(true)}>
                <Text style={styles.buttonText}>بعرفها</Text>
              </Pressable>
            </View>
          </View>
        )}

        {screen === 'quiz' && quizWord && (
          <View style={styles.box}>
            <Text style={styles.heading}>شو معنى: {quizWord.de}؟</Text>
            {quizOptions.map((option) => {
              const isCorrect = option.id === quizWord.id;
              const isChosen = quizAnswer === option.id;
              return (
                <Pressable
                  key={option.id}
                  onPress={() => answerQuiz(option)}
                  style={[
                    styles.option,
                    quizAnswer && isCorrect && styles.optionCorrect,
                    quizAnswer && isChosen && !isCorrect && styles.optionWrong,
                  ]}
                >
                  <Text style={styles.body}>{option.ar}</Text>
                </Pressable>
              );
            })}
            {quizAnswer && (
              <Pressable style={styles.button} onPress={nextQuiz}>
                <Text style={styles.buttonText}>السؤال اللي بعده</Text>
              </Pressable>
            )}
          </View>
        )}

        {screen === 'schreiben' && (
          <View style={styles.box}>
            <Text style={styles.heading}>تمرين Schreiben</Text>
            <TextInput
              style={styles.textArea}
              multiline
              value={text}
              onChangeText={setText}
              placeholder="Sehr geehrte Damen und Herren, ..."
              textAlignVertical="top"
            />
            <Text style={styles.body}>عدد الكلمات: {wordCount}</Text>
            {CHECKLIST.map((item) => (
              <Pressable
                key={item}
                style={styles.checkRow}
                onPress={() => setChecks((prev) => ({ ...prev, [item]: !prev[item] }))}
              >
                <Text style={styles.body}>{checks[item] ? '☑' : '☐'} {item}</Text>
              </Pressable>
            ))}
          </View>
        )}

        {screen === 'add' && (
          <View style={styles.box}>
            <Text style={styles.heading}>إضافة كلمة جديدة</Text>
            <TextInput style={styles.input} value={newDe} onChangeText={setNewDe} placeholder="الكلمة بالألماني، مثال: die Aufgabe" />
            <TextInput style={styles.input} value={newAr} onChangeText={setNewAr} placeholder="المعنى بالعربي" />
            <TextInput style={styles.input} value={newExample} onChangeText={setNewExample} placeholder="مثال بالألماني (اختياري)" />
            <Pressable style={styles.button} onPress={addWord}>
              <Text style={styles.buttonText}>احفظها بـ SQLite</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SQLiteProvider databaseName="b2-beruf.db" onInit={initDatabase}>
      <MainApp />
    </SQLiteProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f6f7fb' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 20 },
  container: { padding: 20, gap: 16 },
  title: { fontSize: 28, fontWeight: '700', textAlign: 'center' },
  subtitle: { fontSize: 15, color: '#555', textAlign: 'center' },
  error: { fontSize: 15, color: '#c0392b', textAlign: 'center' },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  tab: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: '#e5e7ef' },
  tabActive: { backgroundColor: '#2456c8' },
  tabText: { fontSize: 14, color: '#222' },
  tabTextActive: { color: '#fff', fontWeight: '700' },
  box: { backgroundColor: '#fff', borderRadius: 16, padding: 18, gap: 14 },
  heading: { fontSize: 20, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 24 },
  card: { backgroundColor: '#fff', borderRadius: 20, padding: 28, minHeight: 220, justifyContent: 'center', alignItems: 'center', gap: 14 },
  category: { fontSize: 13, color: '#2456c8', fontWeight: '700' },
  cardMain: { fontSize: 30, fontWeight: '700', textAlign: 'center' },
  row: { flexDirection: 'row', gap: 10, marginTop: 12 },
  half: { flex: 1 },
  button: { backgroundColor: '#2456c8', borderRadius: 12, paddingVertical: 13, paddingHorizontal: 16, alignItems: 'center' },
  green: { backgroundColor: '#178a4c' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  option: { borderWidth: 1, borderColor: '#d7dae3', borderRadius: 12, padding: 14 },
  optionCorrect: { backgroundColor: '#dff5e6', borderColor: '#178a4c' },
  optionWrong: { backgroundColor: '#fde3e3', borderColor: '#c0392b' },
  textArea: { minHeight: 180, borderWidth: 1, borderColor: '#d7dae3', borderRadius: 12, padding: 14, fontSize: 16 },
  checkRow: { paddingVertical: 6 },
  input: { borderWidth: 1, borderColor: '#d7dae3', borderRadius: 12, padding: 13, fontSize: 16, backgroundColor: '#fff' },
});
