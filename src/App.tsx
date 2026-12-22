import { useEffect, useRef, useState } from 'react';
import {
  Clapperboard, Home, Film, Sparkles, UserRound, Plus, Upload, Play, Pause,
  Scissors, Trash2, Download, Type, Crop, Gauge, Volume2, ChevronLeft,
  Search, Settings2, X, Check, Layers, Image as ImageIcon, Music2, Split,
  RotateCcw, FolderOpen, MoreHorizontal, Undo2, Redo2, Waves, ZoomIn, ZoomOut
} from 'lucide-react';

type Clip = {
  id: string;
  file: File;
  url: string;
  name: string;
  duration: number;
  start: number;
  end: number;
  speed: number;
  volume: number;
  text: string;
  ratio: string;
  cropMode: 'Fit' | 'Fill';
  positionX?: number;
  positionY?: number;
  rotation?: number;
  textSize: number;
  textPosition: 'Top' | 'Center' | 'Bottom';
  kind?: 'video' | 'image';
  textAnimation?: 'None' | 'Fade' | 'Pop' | 'Slide';
  brightness?: number;
  contrast?: number;
  saturation?: number;
  effect?: EffectName;
  effectIntensity?: number;
  fadeIn?: number;
  fadeOut?: number;
  sourceWidth?: number;
  sourceHeight?: number;
  keyframes?: MotionKeyframe[];
  transitionIn?: TransitionName;
  transitionDuration?: number;
};
type Tab = 'Home' | 'Templates' | 'Edit' | 'AI Lab' | 'Library' | 'Me';
type ToolPanel = 'Media' | 'Audio' | 'Text' | 'Crop' | 'Speed' | 'Color' | 'Effects' | 'Fade' | 'Motion' | 'Transitions' | 'Layers' | 'More';
type TransitionName = 'None' | 'Fade' | 'Zoom' | 'Slide Left' | 'Slide Right' | 'Blur';
type EffectName = 'Original' | 'Cinematic' | 'Vintage' | 'Warm' | 'Cool' | 'Noir' | 'Fade' | 'Vivid' | 'Dream' | 'Golden' | 'Teal' | 'Matte';
type MotionKeyframe = { time: number; scale: number; rotation: number; opacity: number };
type TransitionFrame = { opacity: number; scale: number; offset: number; blur: number };

const getTransitionAtTime = (clip: Pick<Clip, 'transitionIn' | 'transitionDuration'>, elapsed: number): TransitionFrame => {
  const type = clip.transitionIn || 'None';
  const duration = Math.max(0.1, Math.min(3, clip.transitionDuration ?? 0.6));
  const progress = type === 'None' ? 1 : Math.max(0, Math.min(1, elapsed / duration));
  const eased = 1 - Math.pow(1 - progress, 3);
  if (type === 'Fade') return { opacity: eased, scale: 1, offset: 0, blur: 0 };
  if (type === 'Zoom') return { opacity: eased, scale: 0.78 + eased * 0.22, offset: 0, blur: 0 };
  if (type === 'Slide Left') return { opacity: 1, scale: 1, offset: (1 - eased) * 28, blur: 0 };
  if (type === 'Slide Right') return { opacity: 1, scale: 1, offset: (eased - 1) * 28, blur: 0 };
  if (type === 'Blur') return { opacity: 0.55 + eased * 0.45, scale: 1, offset: 0, blur: (1 - eased) * 14 };
  return { opacity: 1, scale: 1, offset: 0, blur: 0 };
};

const fmt = (value: number) => {
  const n = Number.isFinite(value) && value > 0 ? value : 0;
  const minutes = Math.floor(n / 60);
  const seconds = Math.floor(n % 60);
  const tenths = Math.floor((n % 1) * 10);
  return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0') + '.' + tenths;
};
const uid = () => Math.random().toString(36).slice(2, 10);

type MusicTrack = {
  file: File;
  url: string;
  name: string;
  duration: number;
  volume: number;
  fadeIn?: number;
  fadeOut?: number;
};

type SavedProject = {
  project: string;
  clips: Array<Omit<Clip, 'url'>>;
  music?: Omit<MusicTrack, 'url'> | null;
  updatedAt?: number;
};
type SavedProjectSummary = { id: string; project: string; updatedAt: number; clipCount: number; hasMusic: boolean };
type HistorySnapshot = { project: string; clips: Clip[]; music: MusicTrack | null };

const historyKey = (snapshot: HistorySnapshot) => JSON.stringify({
  project: snapshot.project,
  clips: snapshot.clips.map(({ file, url, ...clip }) => clip),
  music: snapshot.music ? { name: snapshot.music.name, duration: snapshot.music.duration, volume: snapshot.music.volume, fadeIn: snapshot.music.fadeIn || 0, fadeOut: snapshot.music.fadeOut || 0 } : null
});

const openProjectDatabase = (): Promise<IDBDatabase> => new Promise((resolve, reject) => {
  const request = indexedDB.open('cap-kai-projects', 1);
  request.onupgradeneeded = () => {
    if (!request.result.objectStoreNames.contains('projects')) {
      request.result.createObjectStore('projects');
    }
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error || new Error('Could not open local project storage'));
});

const loadProjectLocally = async (): Promise<SavedProject | null> => {
  const db = await openProjectDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction('projects', 'readonly').objectStore('projects').get('current');
    request.onsuccess = () => {
      db.close();
      resolve((request.result as SavedProject | undefined) || null);
    };
    request.onerror = () => {
      db.close();
      reject(request.error || new Error('Could not restore the saved project'));
    };
  });
};

const saveProjectLocally = async (projectName: string, projectClips: Clip[], projectMusic: MusicTrack | null, storageKey = 'current') => {
  const db = await openProjectDatabase();
  const saved: SavedProject = {
    project: projectName,
    clips: projectClips.map(({ url, ...clip }) => clip),
    music: projectMusic ? (({ url, ...track }) => track)(projectMusic) : null,
    updatedAt: Date.now()
  };
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('projects', 'readwrite');
    const store = transaction.objectStore('projects');
    store.put(saved, storageKey);
    // Keep a dedicated last-opened recovery copy without exposing it as a duplicate Library item.
    if (storageKey !== 'current') store.put(saved, 'current');
    transaction.oncomplete = () => {
      db.close();
      resolve();
    };
    transaction.onerror = () => {
      db.close();
      reject(transaction.error || new Error('Could not save the project'));
    };
    transaction.onabort = () => {
      db.close();
      reject(transaction.error || new Error('Project save was interrupted'));
    };
  });
};

const loadProjectByKey = async (key: string): Promise<SavedProject | null> => {
  const db = await openProjectDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction('projects', 'readonly').objectStore('projects').get(key);
    request.onsuccess = () => { db.close(); resolve((request.result as SavedProject | undefined) || null); };
    request.onerror = () => { db.close(); reject(request.error || new Error('Could not open saved project')); };
  });
};

const listSavedProjectsLocally = async (): Promise<SavedProjectSummary[]> => {
  const db = await openProjectDatabase();
  return new Promise((resolve, reject) => {
    const store = db.transaction('projects', 'readonly').objectStore('projects');
    const keysRequest = store.getAllKeys();
    const valuesRequest = store.getAll();
    let keys: IDBValidKey[] = [];
    let values: SavedProject[] = [];
    const finish = () => {
      if (keysRequest.readyState !== 'done' || valuesRequest.readyState !== 'done') return;
      db.close();
      const hasSeparateProjects = keys.some((key) => String(key) !== 'current');
      const rows = keys.map((key, index) => ({ id: String(key), project: values[index]?.project || 'Untitled project', updatedAt: values[index]?.updatedAt || 0, clipCount: values[index]?.clips?.length || 0, hasMusic: Boolean(values[index]?.music) }));
      resolve(rows.filter((row) => (row.id !== 'current' || !hasSeparateProjects) && (row.clipCount > 0 || row.hasMusic)).sort((a, b) => b.updatedAt - a.updatedAt));
    };
    keysRequest.onsuccess = () => { keys = keysRequest.result; finish(); };
    valuesRequest.onsuccess = () => { values = valuesRequest.result as SavedProject[]; finish(); };
    keysRequest.onerror = valuesRequest.onerror = () => { db.close(); reject(keysRequest.error || valuesRequest.error || new Error('Could not list saved projects')); };
  });
};

const deleteProjectLocally = async (key: string, removeRecoveryCopy = false) => {
  const db = await openProjectDatabase();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('projects', 'readwrite');
    const store = transaction.objectStore('projects');
    store.delete(key);
    if (removeRecoveryCopy && key !== 'current') store.delete('current');
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onerror = () => { db.close(); reject(transaction.error || new Error('Could not delete project')); };
    transaction.onabort = () => { db.close(); reject(transaction.error || new Error('Project deletion was interrupted')); };
  });
};

const templates = [
  { name: 'Gaming Velocity', group: 'Gaming', tags: ['Gaming', 'Velocity', 'Pro', 'Sports'], duration: '00:12', tone: 'blue' },
  { name: 'Cinematic Story', group: 'Cinematic', tags: ['Cinematic', 'Pro', 'Motivation', 'Travel'], duration: '00:18', tone: 'warm' },
  { name: 'Daily Vlog', group: 'Lifestyle', tags: ['Daily life', 'Lifestyle', 'Travel', 'School life'], duration: '00:20', tone: 'green' },
  { name: 'Photo Rhythm', group: 'Photo', tags: ['Photo', 'Selfie', 'Lyrics', 'Fashion'], duration: '00:10', tone: 'pink' },
  { name: 'Travel Diary', group: 'Travel', tags: ['Travel', 'Daily life', 'Family', 'Anniversary'], duration: '00:22', tone: 'blue' },
  { name: 'Beat Flash', group: 'Gaming', tags: ['Gaming', 'Velocity', 'Meme', 'Sports'], duration: '00:09', tone: 'pink' },
  { name: 'Film Mood', group: 'Cinematic', tags: ['Cinematic', 'Relationship', 'Friendship', 'Motivation'], duration: '00:15', tone: 'green' },
  { name: 'Memory Reel', group: 'Photo', tags: ['Photo', 'Family', 'Friendship', 'School life', 'Anniversary'], duration: '00:16', tone: 'warm' },
  { name: 'Lyrics Moment', group: 'Photo', tags: ['Lyrics', 'Relationship', 'Selfie', 'Fashion'], duration: '00:14', tone: 'pink' },
  { name: 'Creator Intro', group: 'Cinematic', tags: ['Pro', 'Gaming', 'Motivation', 'AI'], duration: '00:08', tone: 'blue' }
];
const effectPresets: Array<{ name: EffectName; description: string; brightness: number; contrast: number; saturation: number; sepia: number; grayscale: number; hue: number }> = [
  { name: 'Original', description: 'Keep the source look', brightness: 100, contrast: 100, saturation: 100, sepia: 0, grayscale: 0, hue: 0 },
  { name: 'Cinematic', description: 'Muted, film-inspired contrast', brightness: 97, contrast: 112, saturation: 84, sepia: 8, grayscale: 0, hue: -3 },
  { name: 'Vintage', description: 'Soft nostalgic warmth', brightness: 104, contrast: 91, saturation: 78, sepia: 34, grayscale: 0, hue: -7 },
  { name: 'Warm', description: 'Golden skin and sunlight', brightness: 103, contrast: 104, saturation: 112, sepia: 18, grayscale: 0, hue: -5 },
  { name: 'Cool', description: 'Crisp cool-toned mood', brightness: 101, contrast: 108, saturation: 105, sepia: 0, grayscale: 0, hue: 9 },
  { name: 'Noir', description: 'High-contrast monochrome', brightness: 96, contrast: 128, saturation: 100, sepia: 0, grayscale: 100, hue: 0 },
  { name: 'Fade', description: 'Soft low-contrast finish', brightness: 110, contrast: 82, saturation: 76, sepia: 5, grayscale: 0, hue: 0 },
  { name: 'Vivid', description: 'Punchy color and clarity', brightness: 102, contrast: 116, saturation: 148, sepia: 0, grayscale: 0, hue: 0 },
  { name: 'Dream', description: 'Gentle, airy pastel look', brightness: 109, contrast: 91, saturation: 112, sepia: 9, grayscale: 0, hue: -4 },
  { name: 'Golden', description: 'Rich golden-hour color', brightness: 105, contrast: 108, saturation: 126, sepia: 28, grayscale: 0, hue: -8 },
  { name: 'Teal', description: 'Cool teal creative grade', brightness: 99, contrast: 112, saturation: 112, sepia: 0, grayscale: 0, hue: 14 },
  { name: 'Matte', description: 'Subtle soft matte finish', brightness: 106, contrast: 87, saturation: 88, sepia: 4, grayscale: 0, hue: 0 }
];

const getEffectFilter = (effect: EffectName = 'Original', intensity = 100) => {
  const preset = effectPresets.find((item) => item.name === effect) || effectPresets[0];
  const amount = Math.max(0, Math.min(100, intensity)) / 100;
  if (preset.name === 'Original' || amount === 0) return '';
  const blend = (value: number) => 100 + (value - 100) * amount;
  return `brightness(${blend(preset.brightness)}%) contrast(${blend(preset.contrast)}%) saturate(${blend(preset.saturation)}%) sepia(${preset.sepia * amount}%) grayscale(${preset.grayscale * amount}%) hue-rotate(${preset.hue * amount}deg)`;
};

const getClipFilter = (clip: Pick<Clip, 'brightness' | 'contrast' | 'saturation' | 'effect' | 'effectIntensity'>) => [
  `brightness(${clip.brightness ?? 100}%) contrast(${clip.contrast ?? 100}%) saturate(${clip.saturation ?? 100}%)`,
  getEffectFilter(clip.effect, clip.effectIntensity ?? 100)
].filter(Boolean).join(' ');

const getMotionAtTime = (clip: Pick<Clip, 'keyframes'>, elapsed: number): MotionKeyframe => {
  const frames = [...(clip.keyframes || [])].sort((a, b) => a.time - b.time);
  if (!frames.length) return { time: elapsed, scale: 100, rotation: 0, opacity: 100 };
  if (elapsed <= frames[0].time) return { ...frames[0], time: elapsed };
  const last = frames[frames.length - 1];
  if (elapsed >= last.time) return { ...last, time: elapsed };
  const nextIndex = frames.findIndex((frame) => frame.time >= elapsed);
  const previous = frames[Math.max(0, nextIndex - 1)];
  const next = frames[nextIndex];
  const progress = (elapsed - previous.time) / Math.max(0.001, next.time - previous.time);
  return {
    time: elapsed,
    scale: previous.scale + (next.scale - previous.scale) * progress,
    rotation: previous.rotation + (next.rotation - previous.rotation) * progress,
    opacity: previous.opacity + (next.opacity - previous.opacity) * progress
  };
};

const categories = [
  'For you', 'Following', 'Pro', 'Daily life', 'Selfie', 'Velocity', 'AI', 'Lyrics',
  'Relationship', 'Friendship', 'Family', 'Meme', 'School life', 'Travel',
  'Anniversary', 'Fashion', 'Sports', 'Gaming', 'Cinematic', 'Photo'
];

const getTemplatePreset = (item: typeof templates[number]) => item.tags.includes('Velocity')
  ? { speed: 1.5, ratio: '9:16', cropMode: 'Fill' as const }
  : item.tags.includes('Cinematic')
    ? { speed: 1, ratio: '16:9', cropMode: 'Fit' as const }
    : item.tags.includes('Travel')
      ? { speed: 1, ratio: '9:16', cropMode: 'Fill' as const }
      : { speed: 1, ratio: 'Original', cropMode: 'Fit' as const };

function App() {
  const [tab, setTab] = useState<Tab>('Home');
  const [clips, setClips] = useState<Clip[]>([]);
  const [selected, setSelected] = useState('');
  const [project, setProject] = useState('Untitled project');
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [notice, setNotice] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem('cap-kai-theme') !== 'light';
    } catch {
      return false;
    }
  });
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('For you');
  const [libraryFilter, setLibraryFilter] = useState<'All' | 'Video' | 'Photo' | 'Projects'>('All');
  const [librarySearch, setLibrarySearch] = useState('');
  const [pendingTemplate, setPendingTemplate] = useState('');
  const [textDraft, setTextDraft] = useState('');
  const [panel, setPanel] = useState<ToolPanel>('Media');
  const [editorMode, setEditorMode] = useState<'simple' | 'pro'>('simple');
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const [projectImportStage, setProjectImportStage] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [zoom, setZoom] = useState(1);
  const rulerRef = useRef<HTMLDivElement>(null);
  const [exportSettingsOpen, setExportSettingsOpen] = useState(false);
  const [exportResolution, setExportResolution] = useState<'540' | '720' | '1080'>('720');
  const [exportFrameRate, setExportFrameRate] = useState<24 | 30 | 60>(30);
  const [exportBitrate, setExportBitrate] = useState<2500000 | 5000000 | 8000000>(5000000);
  const [exportUrl, setExportUrl] = useState('');
  const [hydrated, setHydrated] = useState(false);
  const [saveState, setSaveState] = useState('Restoring project…');
  const [activeProjectId, setActiveProjectId] = useState('current');
  const [savedProjects, setSavedProjects] = useState<SavedProjectSummary[]>([]);
  const [music, setMusic] = useState<MusicTrack | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioPreviewRef = useRef<HTMLAudioElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const clipsRef = useRef<Clip[]>([]);
  const exportUrlRef = useRef('');
  const historyRef = useRef<HistorySnapshot[]>([]);
  const historyIndexRef = useRef(-1);
  const mediaUrlsRef = useRef<Set<string>>(new Set());

  clipsRef.current = clips;
  exportUrlRef.current = exportUrl;

  useEffect(() => {
    try {
      localStorage.setItem('cap-kai-theme', darkMode ? 'dark' : 'light');
    } catch {
      // Theme preference is optional; editing must continue if storage is blocked.
    }
  }, [darkMode]);

  const active = clips.find((clip) => clip.id === selected) || clips[0];
  const duration = active ? Math.max(0, active.end - active.start) : 0;
  const activeClipIndex = active ? clips.findIndex((clip) => clip.id === active.id) : -1;
  const projectElapsed = active
    ? clips.slice(0, Math.max(0, activeClipIndex)).reduce((total, clip) => total + Math.max(0, clip.end - clip.start) / Math.max(0.1, clip.speed), 0)
      + Math.max(0, time - active.start) / Math.max(0.1, active.speed)
    : 0;
  const projectDuration = clips.reduce((total, clip) => total + Math.max(0, clip.end - clip.start) / Math.max(0.1, clip.speed), 0);
  const motionElapsed = active ? Math.max(0, (time - active.start) / Math.max(0.1, active.speed)) : 0;
  const activeMotion = active ? getMotionAtTime(active, motionElapsed) : { time: 0, scale: 100, rotation: 0, opacity: 100 };
  const activeTransition = active ? getTransitionAtTime(active, motionElapsed) : { opacity: 1, scale: 1, offset: 0, blur: 0 };
  const hasMotionKeyframe = Boolean(active?.keyframes?.some((frame) => Math.abs(frame.time - motionElapsed) < 0.08));
  const pxPerSec = 40 * zoom;
  const clipSpan = (clip: Clip) => Math.max(0.1, (clip.end - clip.start) / Math.max(0.1, clip.speed));
  const timelineSeconds = Math.max(10, Math.ceil(projectDuration) + 2);
  const tickStep = pxPerSec >= 60 ? 1 : pxPerSec >= 30 ? 2 : 5;
  const playheadPx = projectElapsed * pxPerSec;
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const thumbRequested = useRef<Set<string>>(new Set());
  const thumbOf = (clip: Clip) => (clip.kind === 'image' ? clip.url : thumbs[clip.id]);

  const seekFromRuler = (event: { currentTarget: HTMLElement; clientX: number }) => {
    const track = event.currentTarget.querySelector('.ck-ruler-track');
    if (!track || !clips.length) return;
    const t = Math.max(0, (event.clientX - track.getBoundingClientRect().left) / pxPerSec);
    let acc = 0;
    for (const clip of clips) {
      const span = clipSpan(clip);
      if (t <= acc + span || clip === clips[clips.length - 1]) {
        if (clip.id === active?.id) {
          seek(clip.start + Math.max(0, Math.min(span, t - acc)) * clip.speed);
        } else {
          setSelected(clip.id);
          setPlaying(false);
        }
        return;
      }
      acc += span;
    }
  };

  useEffect(() => {
    clips.forEach((clip) => {
      if (clip.kind === 'image' || thumbRequested.current.has(clip.id)) return;
      thumbRequested.current.add(clip.id);
      const probe = document.createElement('video');
      probe.muted = true;
      probe.playsInline = true;
      probe.preload = 'auto';
      probe.onloadeddata = () => {
        probe.currentTime = Math.min(clip.start + 0.1, Math.max(0, (probe.duration || 1) - 0.1));
      };
      probe.onseeked = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 160;
          canvas.height = 90;
          const ctx = canvas.getContext('2d');
          if (ctx && probe.videoWidth && probe.videoHeight) {
            const s = Math.max(160 / probe.videoWidth, 90 / probe.videoHeight);
            const w = probe.videoWidth * s;
            const h = probe.videoHeight * s;
            ctx.drawImage(probe, (160 - w) / 2, (90 - h) / 2, w, h);
            setThumbs((old) => ({ ...old, [clip.id]: canvas.toDataURL('image/jpeg', 0.6) }));
          }
        } catch {
          // Thumbnails are optional; the timeline works without them.
        }
        probe.removeAttribute('src');
        probe.load();
      };
      probe.src = clip.url;
    });
  }, [clips.map((clip) => clip.id).join(',')]);

  const startTrim = (event: { stopPropagation: () => void; preventDefault: () => void; clientX: number }, clip: Clip, edge: 'start' | 'end') => {
    event.stopPropagation();
    event.preventDefault();
    setSelected(clip.id);
    setPlaying(false);
    const x0 = event.clientX;
    const start0 = clip.start;
    const end0 = clip.end;
    const maxEnd = clip.kind === 'image' ? 30 : clip.duration;
    const move = (e: PointerEvent) => {
      const delta = ((e.clientX - x0) / pxPerSec) * clip.speed;
      if (edge === 'start') {
        patch(clip.id, { start: Math.max(0, Math.min(end0 - 0.1, start0 + delta)) });
      } else {
        const end = Math.max(start0 + 0.1, Math.min(maxEnd, end0 + delta));
        patch(clip.id, clip.kind === 'image' ? { end, duration: Math.max(clip.duration, end) } : { end });
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  useEffect(() => {
    if (tab !== 'Edit') return;
    const lane = document.querySelector<HTMLElement>('.ck-video-track:not(.ck-audio-track) .ck-track-lane');
    if (!lane) return;
    const sync = () => {
      if (rulerRef.current) rulerRef.current.scrollLeft = lane.scrollLeft;
    };
    lane.addEventListener('scroll', sync);
    return () => lane.removeEventListener('scroll', sync);
  }, [tab, projectImportStage, clips.length]);

  useEffect(() => {
    if (tab !== 'Edit' || !playing) return;
    const lane = document.querySelector<HTMLElement>('.ck-video-track:not(.ck-audio-track) .ck-track-lane');
    if (!lane) return;
    const x = playheadPx + 8;
    if (x < lane.scrollLeft + 10 || x > lane.scrollLeft + lane.clientWidth - 30) {
      lane.scrollLeft = Math.max(0, x - lane.clientWidth / 3);
    }
  }, [Math.round(playheadPx / 20), playing, tab]);

  useEffect(() => {
    if (!active) {
      setTime(0);
      setPlaying(false);
      return;
    }
    setTime(active.start);
    setTextDraft(active.text);
  }, [selected]);

  useEffect(() => {
    const video = videoRef.current;
    if (tab !== 'Edit' || !video || !active || active.kind === 'image') return;
    const onMetadata = () => {
      video.currentTime = active.start;
      video.playbackRate = active.speed;
      video.volume = active.volume;
      setTime(active.start);
    };
    video.addEventListener('loadedmetadata', onMetadata);
    video.src = active.url;
    video.load();
    return () => video.removeEventListener('loadedmetadata', onMetadata);
  }, [active?.id, tab]);

  useEffect(() => {
    const video = videoRef.current;
    if (tab !== 'Edit' || !video) return;
    if (playing) video.play().catch(() => setPlaying(false));
    else video.pause();
  }, [playing, selected, tab]);

  useEffect(() => {
    const audio = audioPreviewRef.current;
    if (!audio) return;
    if (!music) {
      audio.pause();
      audio.removeAttribute('src');
      return;
    }
    if (audio.src !== music.url) {
      audio.src = music.url;
      audio.currentTime = 0;
    }
    audio.loop = true;
    if (tab === 'Edit' && playing) audio.play().catch(() => setNotice('Music preview could not start in this browser.'));
    else audio.pause();
  }, [music, playing, tab]);

  useEffect(() => {
    const audio = audioPreviewRef.current;
    if (!audio || !music || tab !== 'Edit') return;
    const fadeIn = music.fadeIn || 0;
    const fadeOut = music.fadeOut || 0;
    const fadeLevel = Math.min(
      1,
      fadeIn ? Math.max(0, projectElapsed / fadeIn) : 1,
      fadeOut ? Math.max(0, (projectDuration - projectElapsed) / fadeOut) : 1
    );
    audio.volume = Math.max(0, Math.min(1, music.volume * fadeLevel));
    const targetTime = music.duration > 0 ? projectElapsed % music.duration : 0;
    if (playing && audio.readyState >= 1 && Math.abs(audio.currentTime - targetTime) > 0.8) {
      audio.currentTime = targetTime;
    }
  }, [music, projectElapsed, projectDuration, playing, tab]);

  useEffect(() => {
    const video = videoRef.current;
    if (tab !== 'Edit' || !video || !active || active.kind === 'image') return;
    const tick = () => {
      setTime(video.currentTime);
      const elapsed = Math.max(0, (video.currentTime - active.start) / active.speed);
      const total = Math.max(0, (active.end - active.start) / active.speed);
      const fadeIn = active.fadeIn || 0;
      const fadeOut = active.fadeOut || 0;
      const fadeLevel = Math.min(1, fadeIn ? elapsed / fadeIn : 1, fadeOut ? Math.max(0, (total - elapsed) / fadeOut) : 1);
      video.volume = active.volume * fadeLevel;
      if (video.currentTime >= active.end) {
        const currentClips = clipsRef.current;
        const currentIndex = currentClips.findIndex((clip) => clip.id === active.id);
        const nextClip = currentClips[currentIndex + 1];
        if (nextClip) {
          setSelected(nextClip.id);
          setTime(nextClip.start);
        } else {
          video.pause();
          setPlaying(false);
          video.currentTime = active.start;
          setTime(active.start);
        }
      }
    };
    video.addEventListener('timeupdate', tick);
    return () => video.removeEventListener('timeupdate', tick);
  }, [active, tab]);

  useEffect(() => {
    if (tab !== 'Edit' || !active || active.kind !== 'image' || !playing) return;
    let cursor = time;
    const timer = window.setInterval(() => {
      cursor += 0.05 * active.speed;
      if (cursor >= active.end) {
        const currentIndex = clipsRef.current.findIndex((clip) => clip.id === active.id);
        const nextClip = clipsRef.current[currentIndex + 1];
        if (nextClip) {
          setSelected(nextClip.id);
          setTime(nextClip.start);
        } else {
          setTime(active.start);
          setPlaying(false);
        }
        return;
      }
      setTime(cursor);
    }, 50);
    return () => window.clearInterval(timer);
  }, [active, playing, tab]);

  useEffect(() => {
    let cancelled = false;
    loadProjectLocally()
      .then((saved) => {
        if (cancelled) return;
        if (saved) {
          const restored = saved.clips
            .filter((clip) => clip.file instanceof Blob)
            .map((clip) => { const url = URL.createObjectURL(clip.file); mediaUrlsRef.current.add(url); return { ...clip, url }; });
          setProject(saved.project || 'Untitled project');
          setClips(restored);
          setSelected(restored[0]?.id || '');
          if (saved.music?.file instanceof Blob) {
            const musicUrl = URL.createObjectURL(saved.music.file);
            mediaUrlsRef.current.add(musicUrl);
            setMusic({ ...saved.music, url: musicUrl });
          }
          setSaveState('Saved on this device');
        } else {
          setSaveState('Ready to save');
        }
        setHydrated(true);
        listSavedProjectsLocally().then(setSavedProjects).catch(() => setNotice('Saved project list could not be loaded.'));
      })
      .catch(() => {
        if (cancelled) return;
        setSaveState('Local save unavailable');
        setHydrated(true);
        setNotice('Device storage could not be opened. You can still edit and export this session.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    setSaveState('Saving…');
    const timeout = window.setTimeout(() => {
      saveProjectLocally(project, clips, music, activeProjectId)
        .then(() => { setSaveState('Saved on this device'); listSavedProjectsLocally().then(setSavedProjects).catch(() => undefined); })
        .catch(() => {
          setSaveState('Save failed');
          setNotice('Could not save this project on the device. Check available storage space.');
        });
    }, 450);
    return () => window.clearTimeout(timeout);
  }, [clips, project, music, hydrated, activeProjectId]);

  useEffect(() => () => {
    mediaUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    if (exportUrlRef.current) URL.revokeObjectURL(exportUrlRef.current);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const current: HistorySnapshot = { project, clips, music };
    const timeout = window.setTimeout(() => {
      const key = historyKey(current);
      const currentIndex = historyIndexRef.current;
      const existing = historyRef.current[currentIndex];
      if (existing && historyKey(existing) === key) return;
      if (!historyRef.current.length) {
        historyRef.current = [current];
        historyIndexRef.current = 0;
      } else {
        historyRef.current = historyRef.current.slice(0, currentIndex + 1);
        historyRef.current.push(current);
        if (historyRef.current.length > 50) historyRef.current.shift();
        historyIndexRef.current = historyRef.current.length - 1;
      }
      setCanUndo(historyIndexRef.current > 0);
      setCanRedo(historyIndexRef.current < historyRef.current.length - 1);
    }, 450);
    return () => window.clearTimeout(timeout);
  }, [clips, project, music, hydrated]);

  const patch = (id: string, changes: Partial<Clip>) => {
    setClips((old) => old.map((clip) => {
      if (clip.id === id) return { ...clip, ...changes };
      // A rendered video has one project canvas, so aspect ratio is shared by every segment.
      return changes.ratio ? { ...clip, ratio: changes.ratio } : clip;
    }));
  };

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const incoming = Array.from(files).filter((file) => file.type.startsWith('video/') || file.type.startsWith('image/'));
    if (!incoming.length) {
      setNotice('Choose image or video files to add to the timeline.');
      return;
    }
    setProjectImportStage(false);
    const made: Clip[] = incoming.map((file) => ({
      id: uid(),
      file,
      url: URL.createObjectURL(file),
      name: file.name,
      duration: file.type.startsWith('image/') ? 5 : 0,
      start: 0,
      end: file.type.startsWith('image/') ? 5 : 0,
      speed: 1,
      volume: 1,
      text: '',
      ratio: 'Original',
      cropMode: 'Fit',
      positionX: 0,
      positionY: 0,
      rotation: 0,
      textSize: 42,
      textPosition: 'Bottom',
      kind: file.type.startsWith('image/') ? 'image' : 'video',
      textAnimation: 'None',
      brightness: 100,
      contrast: 100,
      saturation: 100,
      effect: 'Original',
      effectIntensity: 100,
      fadeIn: 0,
      fadeOut: 0
    }));
    const queuedTemplate = pendingTemplate ? templates.find((item) => item.name === pendingTemplate) : undefined;
    made.forEach((clip) => mediaUrlsRef.current.add(clip.url));
    const discardUnreadableMedia = (clip: Clip, mediaType: 'image' | 'video') => {
      if (!clipsRef.current.some((item) => item.id === clip.id)) return;
      URL.revokeObjectURL(clip.url);
      mediaUrlsRef.current.delete(clip.url);
      const remaining = clipsRef.current.filter((item) => item.id !== clip.id);
      setClips((old) => old.filter((item) => item.id !== clip.id));
      setSelected((current) => current === clip.id ? (remaining[0]?.id || '') : current);
      setNotice('This ' + mediaType + ' could not be decoded and was removed from the timeline. Try another file or format.');
    };
    const clipsToAdd = queuedTemplate
      ? made.map((clip) => ({ ...clip, ...getTemplatePreset(queuedTemplate) }))
      : made;
    setClips((old) => [...old, ...clipsToAdd]);
    setSelected(made[0].id);
    setTab('Edit');
    setPanel(queuedTemplate ? 'Crop' : 'Media');
    setMobilePanelOpen(true);
    if (queuedTemplate) {
      setProject(queuedTemplate.name);
      setPendingTemplate('');
      setNotice(queuedTemplate.name + ' preset applied to your first imported clip.');
    } else {
      setNotice(made.length + (made.length === 1 ? ' media item added to the timeline.' : ' media items added to the timeline.'));
    }
    made.filter((clip) => clip.kind === 'image').forEach((clip) => {
      const image = new Image();
      image.onload = () => {
        setClips((old) => old.map((item) => item.id === clip.id
          ? { ...item, sourceWidth: image.naturalWidth, sourceHeight: image.naturalHeight }
          : item));
      };
      image.onerror = () => discardUnreadableMedia(clip, 'image');
      image.src = clip.url;
    });
    made.filter((clip) => clip.kind !== 'image').forEach((clip) => {
      const probe = document.createElement('video');
      probe.preload = 'metadata';
      probe.onloadedmetadata = () => {
        const length = Number.isFinite(probe.duration) ? probe.duration : 0;
        if (!length || !probe.videoWidth || !probe.videoHeight) {
          discardUnreadableMedia(clip, 'video');
          return;
        }
        setClips((old) => old.map((item) => item.id === clip.id
          ? { ...item, duration: length, end: length, sourceWidth: probe.videoWidth, sourceHeight: probe.videoHeight }
          : item));
      };
      probe.onerror = () => discardUnreadableMedia(clip, 'video');
      probe.src = clip.url;
    });
  };

  const addAudioFile = (file: File | null) => {
    if (!file || !file.type.startsWith('audio/')) {
      setNotice('Choose a supported audio file.');
      return;
    }
    const audio = new Audio();
    const url = URL.createObjectURL(file);
    mediaUrlsRef.current.add(url);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      setMusic({ file, url, name: file.name, duration: Number.isFinite(audio.duration) ? audio.duration : 0, volume: 0.8, fadeIn: 0, fadeOut: 0 });
      setPanel('Audio');
      setMobilePanelOpen(true);
      setNotice('Music track added. It will play across the full timeline and be included in export.');
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      mediaUrlsRef.current.delete(url);
      setNotice('This audio file could not be read by the browser.');
    };
    audio.src = url;
  };

  const applyTemplate = (item: typeof templates[number]) => {
    if (!active) {
      setPendingTemplate(item.name);
      setTab('Edit');
      setPanel('Media');
      setMobilePanelOpen(true);
      setNotice(item.name + ' selected. Import a photo or video and the preset will apply automatically.');
      return;
    }
    const preset = getTemplatePreset(item);
    setClips((current) => current.map((clip) => ({ ...clip, ...preset })));
    setSelected(active.id);
    setProject(item.name);
    setTab('Edit');
    setPanel('Crop');
    setMobilePanelOpen(true);
    setNotice(item.name + ' preset applied to the selected clip. Adjust it in the editor.');
  };

  const runSmartTool = (tool: 'reframe' | 'enhance' | 'caption') => {
    if (!active) {
      setTab('Edit');
      setPanel('Media');
      setMobilePanelOpen(true);
      setNotice('Import a photo or video first, then return to AI Lab to use the local editing helpers.');
      return;
    }
    setTab('Edit');
    setMobilePanelOpen(true);
    if (tool === 'reframe') {
      patch(active.id, { ratio: '9:16', cropMode: 'Fill' });
      setPanel('Crop');
      setNotice('Applied a vertical 9:16 social-video framing preset. This is a local preset, not AI scene detection.');
    } else if (tool === 'enhance') {
      patch(active.id, { brightness: 106, contrast: 108, saturation: 112 });
      setPanel('Color');
      setNotice('Applied a subtle quick-enhance color preset. Fine-tune it in Color tools.');
    } else {
      patch(active.id, { text: 'Your caption', textPosition: 'Bottom', textAnimation: 'Fade' });
      setTextDraft('Your caption');
      setPanel('Text');
      setNotice('Added an editable caption starter. Replace the text in the Text tools.');
    }
  };

  const seek = (value: number) => {
    if (!active) return;
    const next = Math.max(active.start, Math.min(active.end, value));
    if (active.kind !== 'image' && videoRef.current) videoRef.current.currentTime = next;
    setTime(next);
  };

  const split = () => {
    const video = videoRef.current;
    if (!active || (!video && active.kind !== 'image')) {
      setNotice('Import and select a media clip first.');
      return;
    }
    const cut = active.kind === 'image' ? time : (video?.currentTime || time);
    if (cut <= active.start + 0.15 || cut >= active.end - 0.15) {
      setNotice('Move the playhead inside the selected clip before splitting.');
      return;
    }
    const offset = Math.max(0, (cut - active.start) / Math.max(0.1, active.speed));
    const frames = [...(active.keyframes || [])].sort((a, b) => a.time - b.time);
    const atCut = getMotionAtTime(active, offset);
    const first: Clip = {
      ...active,
      id: uid(),
      end: cut,
      fadeOut: 0,
      keyframes: frames.length ? [...frames.filter((f) => f.time < offset), { ...atCut, time: offset }] : undefined
    };
    const second: Clip = {
      ...active,
      id: uid(),
      start: cut,
      fadeIn: 0,
      transitionIn: 'None',
      keyframes: frames.length ? [{ ...atCut, time: 0 }, ...frames.filter((f) => f.time > offset).map((f) => ({ ...f, time: f.time - offset }))] : undefined
    };
    setClips((old) => {
      const index = old.findIndex((clip) => clip.id === active.id);
      return [...old.slice(0, index), first, second, ...old.slice(index + 1)];
    });
    setSelected(second.id);
    setPlaying(false);
    setNotice('Clip split at the playhead.');
  };

  const remove = () => {
    if (!active) return;
    const remaining = clips.filter((clip) => clip.id !== active.id);
    // Keep the source URL alive so Undo can restore this clip safely.
    setClips(remaining);
    setSelected(remaining[0]?.id || '');
    setPlaying(false);
    setNotice('Clip removed from the timeline.');
  };

  const undo = () => {
    if (historyIndexRef.current <= 0) return;
    historyIndexRef.current -= 1;
    const snapshot = historyRef.current[historyIndexRef.current];
    setProject(snapshot.project);
    setClips([...snapshot.clips]);
    setMusic(snapshot.music);
    setSelected(snapshot.clips[0]?.id || '');
    setPlaying(false);
    setCanUndo(historyIndexRef.current > 0);
    setCanRedo(true);
    setNotice('Last edit undone.');
  };

  const redo = () => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    historyIndexRef.current += 1;
    const snapshot = historyRef.current[historyIndexRef.current];
    setProject(snapshot.project);
    setClips([...snapshot.clips]);
    setMusic(snapshot.music);
    setSelected(snapshot.clips[0]?.id || '');
    setPlaying(false);
    setCanUndo(true);
    setCanRedo(historyIndexRef.current < historyRef.current.length - 1);
    setNotice('Edit restored.');
  };

  const applyText = () => {
    if (!active) return;
    patch(active.id, { text: textDraft });
    setNotice('Text overlay updated.');
  };

  const updateMotionKeyframe = (id: string, property: 'scale' | 'rotation' | 'opacity', value: number) => {
    setClips((old) => old.map((clip) => {
      if (clip.id !== id) return clip;
      const at = Math.max(0, (time - clip.start) / Math.max(0.1, clip.speed));
      const frames = [...(clip.keyframes || [])];
      const existing = frames.findIndex((frame) => Math.abs(frame.time - at) < 0.08);
      const current = getMotionAtTime(clip, at);
      const updated = { ...current, time: at, [property]: value };
      if (existing >= 0) frames[existing] = updated;
      else frames.push(updated);
      return { ...clip, keyframes: frames.sort((a, b) => a.time - b.time) };
    }));
  };

  const addMotionKeyframe = () => {
    if (!active) return;
    const at = motionElapsed;
    const frame = { ...activeMotion, time: at };
    setClips((old) => old.map((clip) => {
      if (clip.id !== active.id) return clip;
      const frames = [...(clip.keyframes || [])];
      const existing = frames.findIndex((item) => Math.abs(item.time - at) < 0.08);
      if (existing >= 0) frames[existing] = frame;
      else frames.push(frame);
      return { ...clip, keyframes: frames.sort((a, b) => a.time - b.time) };
    }));
    setNotice('Motion keyframe added at ' + fmt(at) + '.');
  };

  const removeMotionKeyframe = () => {
    if (!active) return;
    setClips((old) => old.map((clip) => clip.id === active.id
      ? { ...clip, keyframes: (clip.keyframes || []).filter((frame) => Math.abs(frame.time - motionElapsed) >= 0.08) }
      : clip));
    setNotice('Motion keyframe removed.');
  };

  const moveClip = (direction: -1 | 1) => {
    if (!active) return;
    const index = clips.findIndex((clip) => clip.id === active.id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= clips.length) return;
    const reordered = [...clips];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    setClips(reordered);
    setNotice('Timeline clip order updated.');
  };

  useEffect(() => {
    const onEditorShortcut = (event: KeyboardEvent) => {
      if (tab !== 'Edit' || settingsOpen || exportSettingsOpen || exporting) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo(); else undo();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
      } else if (event.code === 'Space') {
        event.preventDefault();
        setPlaying((value) => !value);
      } else if (event.key.toLowerCase() === 's' && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        split();
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        if (active) {
          event.preventDefault();
          remove();
        }
      }
    };
    window.addEventListener('keydown', onEditorShortcut);
    return () => window.removeEventListener('keydown', onEditorShortcut);
  }, [tab, settingsOpen, exportSettingsOpen, exporting, active, clips, time, playing, canUndo, canRedo]);

  const exportClip = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!active || !video || !canvas) {
      setNotice('Add a video before exporting.');
      return;
    }
    if (!('MediaRecorder' in window) || !canvas.captureStream) {
      setNotice('This browser does not support video export. Try a recent Chrome browser.');
      return;
    }
    setExporting(true);
    setNotice('Preparing export…');
    try {
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      const width = active.ratio === '9:16' ? 720 : active.ratio === '1:1' ? 720 : 1280;
      const height = active.ratio === '9:16' ? 1280 : active.ratio === '1:1' ? 720 : 720;
      canvas.width = width;
      canvas.height = height;
      video.pause();
      video.currentTime = active.start;
      video.playbackRate = active.speed;      video.volume = active.volume;
      await new Promise<void>((resolve, reject) => {
        if (video.readyState >= 2) resolve();
        else {
          video.onloadeddata = () => resolve();
          video.onerror = () => reject(new Error('Video could not be decoded'));
        }
      });
      const stream = canvas.captureStream(30);
      const source = (video as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream?.();
      if (source) source.getAudioTracks().forEach((track) => stream.addTrack(track));
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType: mime });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onerror = () => {
        stream.getTracks().forEach((track) => track.stop());
        setExporting(false);
        setNotice('The browser could not finish the export.');
      };
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        setExportUrl((old) => {
          if (old) URL.revokeObjectURL(old);
          return url;
        });
        const link = document.createElement('a');
        link.href = url;
        link.download = (project || 'cap-pro-edit').replace(/[^a-z0-9-_]/gi, '-') + '.webm';
        link.click();
        stream.getTracks().forEach((track) => track.stop());
        setExporting(false);
        setPlaying(false);
        setNotice('Export complete — WebM video downloaded.');
      };
      recorder.start(200);
      const drawFrame = () => {
        if (video.currentTime >= active.end) {
          if (recorder.state !== 'inactive') recorder.stop();
          return;
        }
        context.fillStyle = '#000';
        context.fillRect(0, 0, width, height);
        const scale = Math.min(width / video.videoWidth, height / video.videoHeight);
        const drawWidth = video.videoWidth * scale;
        const drawHeight = video.videoHeight * scale;
        context.drawImage(video, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
        if (active.text) {
          context.font = 'bold 42px Arial';
          context.textAlign = 'center';
          context.lineWidth = 5;
          context.strokeStyle = '#000';
          context.fillStyle = '#fff';
          context.strokeText(active.text, width / 2, height * 0.86, width * 0.88);
          context.fillText(active.text, width / 2, height * 0.86, width * 0.88);
        }
        requestAnimationFrame(drawFrame);
      };
      video.currentTime = active.start;
      await video.play();
      requestAnimationFrame(drawFrame);
    } catch (error) {
      setExporting(false);
      setNotice('Export failed: ' + (error instanceof Error ? error.message : 'unknown error'));
    }
  };


  const exportTimeline = async () => {
    const canvas = canvasRef.current;
    if (!clips.length || !canvas) {
      setNotice('Import photos or videos before exporting the timeline.');
      return;
    }
    if (!clips.some((clip) => clip.end - clip.start >= 0.05 && clip.speed > 0)) {
      setNotice('There are no playable clips to export. Check that your media finished loading.');
      return;
    }
    if (!('MediaRecorder' in window) || !canvas.captureStream) {
      setNotice('This browser does not support video export. Try a recent Chrome browser.');
      return;
    }

    setPlaying(false);
    videoRef.current?.pause();
    setExporting(true);
    setNotice('Preparing full timeline export…');
    setExportProgress(0);

    const renderVideo = document.createElement('video');
    renderVideo.playsInline = true;
    renderVideo.preload = 'auto';
    renderVideo.muted = false;
    let stream: MediaStream | null = null;
    let audioContext: AudioContext | null = null;
    let recorder: MediaRecorder | null = null;
    let videoGain: GainNode | null = null;
    let musicGain: GainNode | null = null;
    let musicAudio: HTMLAudioElement | null = null;
    let timelineElapsed = 0;
    const totalTimelineDuration = clips.reduce((total, clip) => total + Math.max(0, clip.end - clip.start) / Math.max(0.1, clip.speed), 0);
    const updateMusicGain = (elapsed: number) => {
      if (!musicGain || !music) return;
      const fadeIn = music.fadeIn || 0;
      const fadeOut = music.fadeOut || 0;
      const level = Math.min(
        1,
        fadeIn ? Math.max(0, elapsed / fadeIn) : 1,
        fadeOut ? Math.max(0, (totalTimelineDuration - elapsed) / fadeOut) : 1
      );
      musicGain.gain.value = Math.max(0, Math.min(1, music.volume * level));
    };

    try {
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');

      const first = clips[0];
      const longEdge = Number(exportResolution);
      let width = first.ratio === '9:16' ? Math.round(longEdge * 9 / 16 / 2) * 2 : first.ratio === '1:1' ? longEdge : Math.round(longEdge * 16 / 9 / 2) * 2;
      let height = first.ratio === '9:16' ? longEdge : first.ratio === '1:1' ? longEdge : Math.round(longEdge * 9 / 16 / 2) * 2;
      if (first.ratio === 'Original' && first.sourceWidth && first.sourceHeight) {
        const sourceScale = longEdge / Math.max(first.sourceWidth, first.sourceHeight);
        width = Math.max(2, Math.round(first.sourceWidth * sourceScale / 2) * 2);
        height = Math.max(2, Math.round(first.sourceHeight * sourceScale / 2) * 2);
      }
      canvas.width = width;
      canvas.height = height;

      stream = canvas.captureStream(exportFrameRate);
      if (typeof window.AudioContext !== 'undefined') {
        audioContext = new window.AudioContext();
        const destination = audioContext.createMediaStreamDestination();
        const videoSource = audioContext.createMediaElementSource(renderVideo);
        videoGain = audioContext.createGain();
        videoSource.connect(videoGain);
        videoGain.connect(destination);
        if (music) {
          musicAudio = new Audio(music.url);
          musicAudio.loop = true;
          musicAudio.preload = 'auto';
          const musicSource = audioContext.createMediaElementSource(musicAudio);
          musicGain = audioContext.createGain();
          musicGain.gain.value = music.volume;
          musicSource.connect(musicGain);
          musicGain.connect(destination);
        }
        destination.stream.getAudioTracks().forEach((track) => stream?.addTrack(track));
        await audioContext.resume();
      } else if (music) {
        throw new Error('This browser cannot mix a separate music track during export.');
      } else {
        const source = (renderVideo as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream?.();
        source?.getAudioTracks().forEach((track) => stream?.addTrack(track));
      }

      const supportedMimeTypes = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
      const mime = supportedMimeTypes.find((type) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(type));
      recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: exportBitrate })
        : new MediaRecorder(stream, { videoBitsPerSecond: exportBitrate });
      const chunks: Blob[] = [];
      const recording = new Promise<Blob>((resolve, reject) => {
        if (!recorder) {
          reject(new Error('Recorder could not be created'));
          return;
        }
        recorder.ondataavailable = (event) => {
          if (event.data.size) chunks.push(event.data);
        };
        recorder.onerror = () => reject(new Error('The browser could not finish recording'));
        recorder.onstop = () => resolve(new Blob(chunks, { type: recorder?.mimeType || 'video/webm' }));
      });
      recorder.start(250);
      if (musicAudio) await musicAudio.play();

      for (let index = 0; index < clips.length; index += 1) {
        const clip = clips[index];
        if (clip.end - clip.start < 0.05) continue;
        setNotice('Rendering clip ' + (index + 1) + ' of ' + clips.length + '…');
        if (clip.kind === 'image') {
          const still = new Image();
          await new Promise<void>((resolve, reject) => {
            still.onload = () => resolve();
            still.onerror = () => reject(new Error('Could not decode image ' + clip.name));
            still.src = clip.url;
          });
          const frames = Math.max(1, Math.ceil(((clip.end - clip.start) / clip.speed) * exportFrameRate));
          for (let frame = 0; frame < frames; frame += 1) {
            updateMusicGain(timelineElapsed + frame / exportFrameRate);
            setExportProgress(Math.min(99, Math.round((timelineElapsed + frame / exportFrameRate) / Math.max(0.1, totalTimelineDuration) * 100)));
            context.fillStyle = '#000';
            context.fillRect(0, 0, width, height);
            context.filter = getClipFilter(clip);
            const scale = clip.cropMode === 'Fill'
              ? Math.max(width / still.naturalWidth, height / still.naturalHeight)
              : Math.min(width / still.naturalWidth, height / still.naturalHeight);
            const drawWidth = still.naturalWidth * scale;
            const drawHeight = still.naturalHeight * scale;
            const elapsed = frame / exportFrameRate;
            const total = frames / exportFrameRate;
            const fadeLevel = Math.min(1, clip.fadeIn ? elapsed / clip.fadeIn : 1, clip.fadeOut ? Math.max(0, (total - elapsed) / clip.fadeOut) : 1);
            const motion = getMotionAtTime(clip, elapsed);
            const transition = getTransitionAtTime(clip, elapsed);
            context.save();
            context.globalAlpha = fadeLevel * motion.opacity / 100 * transition.opacity;
            context.translate(width / 2 + width * ((clip.positionX || 0) + transition.offset) / 100, height / 2 + height * (clip.positionY || 0) / 100);
            context.rotate((motion.rotation + (clip.rotation || 0)) * Math.PI / 180);
            context.scale((motion.scale / 100) * transition.scale, (motion.scale / 100) * transition.scale);
            if (transition.blur > 0) context.filter = getClipFilter(clip) + ` blur(${transition.blur}px)`;
            context.drawImage(still, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
            context.restore();
            context.filter = 'none';
            if (clip.text) {
              const progress = Math.min(1, frame / 30);
              const fade = clip.textAnimation === 'Fade' ? progress : 1;
              const pop = clip.textAnimation === 'Pop' ? 0.65 + 0.35 * Math.min(1, progress * 2) : 1;
              const slide = clip.textAnimation === 'Slide' ? (1 - progress) * 70 : 0;
              context.save();
              context.globalAlpha = fade;
              context.translate(width / 2, 0);
              context.scale(pop, pop);
              context.font = '800 ' + (clip.textSize || 42) + 'px Arial';
              context.textAlign = 'center';
              context.lineWidth = Math.max(3, (clip.textSize || 42) / 9);
              context.strokeStyle = '#000';
              context.fillStyle = '#fff';
              const baseY = clip.textPosition === 'Top' ? height * 0.14 : clip.textPosition === 'Center' ? height * 0.52 : height * 0.86;
              context.strokeText(clip.text, 0, baseY + slide, width * 0.88);
              context.fillText(clip.text, 0, baseY + slide, width * 0.88);
              context.restore();
            }
            await new Promise((resolve) => window.setTimeout(resolve, 1000 / exportFrameRate));
          }
          timelineElapsed += frames / exportFrameRate;
          continue;
        }
        await new Promise<void>((resolve, reject) => {
          const ready = () => {
            renderVideo.removeEventListener('loadeddata', ready);
            renderVideo.removeEventListener('error', failed);
            resolve();
          };
          const failed = () => {
            renderVideo.removeEventListener('loadeddata', ready);
            renderVideo.removeEventListener('error', failed);
            reject(new Error('Could not decode ' + clip.name));
          };
          renderVideo.addEventListener('loadeddata', ready);
          renderVideo.addEventListener('error', failed);
          renderVideo.src = clip.url;
          renderVideo.load();
          if (renderVideo.readyState >= 2) ready();
        });

        renderVideo.pause();
        renderVideo.playbackRate = clip.speed;
        renderVideo.volume = videoGain ? 1 : clip.volume;
        if (videoGain) videoGain.gain.value = clip.volume;
        await new Promise<void>((resolve, reject) => {
          const seeked = () => {
            renderVideo.removeEventListener('seeked', seeked);
            resolve();
          };
          renderVideo.addEventListener('seeked', seeked, { once: true });
          renderVideo.currentTime = clip.start;
          if (Math.abs(renderVideo.currentTime - clip.start) < 0.02) seeked();
        });

        await new Promise<void>((resolve, reject) => {
          const draw = () => {
            if (renderVideo.currentTime >= clip.end || renderVideo.ended) {
              renderVideo.pause();
              resolve();
              return;
            }
            context.fillStyle = '#000';
            context.fillRect(0, 0, width, height);
            context.filter = getClipFilter(clip);
            if (renderVideo.videoWidth && renderVideo.videoHeight) {
              const elapsed = Math.max(0, (renderVideo.currentTime - clip.start) / clip.speed);
              updateMusicGain(timelineElapsed + elapsed);
              setExportProgress(Math.min(99, Math.round((timelineElapsed + elapsed) / Math.max(0.1, totalTimelineDuration) * 100)));
              const total = Math.max(0, (clip.end - clip.start) / clip.speed);
              const fadeLevel = Math.min(1, clip.fadeIn ? elapsed / clip.fadeIn : 1, clip.fadeOut ? Math.max(0, (total - elapsed) / clip.fadeOut) : 1);
              const motion = getMotionAtTime(clip, elapsed);
              const transition = getTransitionAtTime(clip, elapsed);
              if (videoGain) videoGain.gain.value = clip.volume * fadeLevel;
              const scale = clip.cropMode === 'Fill'
                ? Math.max(width / renderVideo.videoWidth, height / renderVideo.videoHeight)
                : Math.min(width / renderVideo.videoWidth, height / renderVideo.videoHeight);
              const drawWidth = renderVideo.videoWidth * scale;
              const drawHeight = renderVideo.videoHeight * scale;
              context.save();
              context.globalAlpha = fadeLevel * motion.opacity / 100 * transition.opacity;
              context.translate(width / 2 + width * ((clip.positionX || 0) + transition.offset) / 100, height / 2 + height * (clip.positionY || 0) / 100);
              context.rotate((motion.rotation + (clip.rotation || 0)) * Math.PI / 180);
              context.scale((motion.scale / 100) * transition.scale, (motion.scale / 100) * transition.scale);
              if (transition.blur > 0) context.filter = getClipFilter(clip) + ` blur(${transition.blur}px)`;
              context.drawImage(renderVideo, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
              context.restore();
            }
            context.filter = 'none';
            if (clip.text) {
              const elapsed = Math.max(0, renderVideo.currentTime - clip.start);
              const progress = Math.min(1, elapsed / 0.8);
              const fade = clip.textAnimation === 'Fade' ? progress : 1;
              const pop = clip.textAnimation === 'Pop' ? 0.65 + 0.35 * Math.min(1, progress * 2) : 1;
              const slide = clip.textAnimation === 'Slide' ? (1 - progress) * 70 : 0;
              context.save();
              context.globalAlpha = fade;
              context.translate(width / 2, 0);
              context.scale(pop, pop);
              context.font = '800 ' + (clip.textSize || 42) + 'px Arial';
              context.textAlign = 'center';
              context.lineWidth = Math.max(3, (clip.textSize || 42) / 9);
              context.strokeStyle = '#000';
              context.fillStyle = '#fff';
              const textY = clip.textPosition === 'Top' ? height * 0.14 : clip.textPosition === 'Center' ? height * 0.52 : height * 0.86;
              context.strokeText(clip.text, 0, textY + slide, width * 0.88);
              context.fillText(clip.text, 0, textY + slide, width * 0.88);
              context.restore();
            }
            requestAnimationFrame(draw);
          };
          renderVideo.play().then(draw).catch(reject);
        });
        timelineElapsed += Math.max(0, clip.end - clip.start) / Math.max(0.1, clip.speed);
      }

      if (recorder.state !== 'inactive') recorder.stop();
      const blob = await recording;
      if (!blob.size) throw new Error('The export produced an empty video');
      const url = URL.createObjectURL(blob);
      setExportUrl((old) => {
        if (old) URL.revokeObjectURL(old);
        return url;
      });
      const link = document.createElement('a');
      link.href = url;
      link.download = (project || 'cap-pro-edit').replace(/[^a-z0-9-_]/gi, '-') + '.webm';
      link.click();
      setNotice('Full timeline exported as a WebM video.');
    } catch (error) {
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      setNotice('Timeline export failed: ' + (error instanceof Error ? error.message : 'unknown error'));
    } finally {
      stream?.getTracks().forEach((track) => track.stop());
      if (audioContext && audioContext.state !== 'closed') await audioContext.close();
      renderVideo.pause();
      renderVideo.removeAttribute('src');
      if (musicAudio) { musicAudio.pause(); musicAudio.removeAttribute('src'); }
      setExporting(false);
    }
  };

  const filteredLibraryClips = clips.filter((clip) => {
    const typeMatch = libraryFilter === 'All' || libraryFilter === 'Projects' || (libraryFilter === 'Photo' ? clip.kind === 'image' : clip.kind !== 'image');
    const searchMatch = (clip.name + ' ' + (clip.kind === 'image' ? 'photo image' : 'video')).toLowerCase().includes(librarySearch.trim().toLowerCase());
    return typeMatch && searchMatch;
  });

  const filteredTemplates = templates.filter((template) => {
    const categoryMatch = category === 'For you' || (category !== 'Following' && template.tags.includes(category));
    const searchMatch = (template.name + ' ' + template.group + ' ' + template.tags.join(' '))
      .toLowerCase().includes(query.toLowerCase());
    return categoryMatch && searchMatch;
  });

  const openSavedProject = async (id: string) => {
    try {
      const saved = await loadProjectByKey(id);
      if (!saved) { setNotice('That saved project could not be found.'); return; }
      mediaUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      mediaUrlsRef.current.clear();
      const restored = saved.clips.filter((clip) => clip.file instanceof Blob).map((clip) => { const url = URL.createObjectURL(clip.file); mediaUrlsRef.current.add(url); return { ...clip, url }; });
      let restoredMusic: MusicTrack | null = null;
      if (saved.music?.file instanceof Blob) { const url = URL.createObjectURL(saved.music.file); mediaUrlsRef.current.add(url); restoredMusic = { ...saved.music, url }; }
      setProject(saved.project || 'Untitled project'); setClips(restored); setMusic(restoredMusic); setSelected(restored[0]?.id || '');
      setActiveProjectId(id); setPlaying(false); setTime(0); setProjectImportStage(false); setTab('Edit'); setPanel('Media'); setMobilePanelOpen(true); setSaveState('Saved on this device'); setNotice('Project opened from this device.');
    } catch { setNotice('Could not open this project. The saved media may be unavailable.'); }
  };

  const removeSavedProject = async (id: string) => {
    if (!window.confirm('Delete this saved project from this device?')) return;
    try { await deleteProjectLocally(id, id === activeProjectId); setSavedProjects((items) => items.filter((item) => item.id !== id)); if (id === activeProjectId) { setActiveProjectId(uid()); setClips([]); setMusic(null); setSelected(''); setProject('Untitled project'); } setNotice('Saved project deleted.'); }
    catch { setNotice('Could not delete the saved project.'); }
  };

  const startNew = () => {
    if ((clips.length || music) && !window.confirm('Start a new project? Your current project will remain saved in Library.')) return;
    if (clips.length || music) {
      const previousProjectId = activeProjectId === 'current' ? uid() : activeProjectId;
      saveProjectLocally(project, clips, music, previousProjectId).then(() => listSavedProjectsLocally().then(setSavedProjects)).catch(() => setNotice('The previous project could not be saved before starting a new one.'));
    }
    setActiveProjectId(uid());
    historyRef.current = [];
    historyIndexRef.current = -1;
    setCanUndo(false);
    setCanRedo(false);
    mediaUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    mediaUrlsRef.current.clear();
    setClips([]);
    setMusic(null);
    setSelected('');
    setPlaying(false);
    setTime(0);
    setProject('Untitled project');
    setTab('Edit');
    setPanel('Media');
    setMobilePanelOpen(false);
    setProjectImportStage(true);
    setNotice('Choose photos or videos to start your project.');
  };

  const navigation: { label: Tab; icon: typeof Home }[] = [
    { label: 'Home', icon: Home },
    { label: 'Edit', icon: Film },
    { label: 'Templates', icon: Clapperboard },
    { label: 'AI Lab', icon: Sparkles },
    { label: 'Library', icon: ImageIcon },
    { label: 'Me', icon: UserRound }
  ];

  return (
    <div className={'ck-app' + (darkMode ? ' dark' : '')}>
      {tab !== 'Edit' ? (
        <>
          <header className="ck-topbar">
            <button className="ck-brand" onClick={() => setTab('Home')}>
              <span className="ck-brand-mark"><span className="ck-brand-glyph">K</span></span>
              <span>CAP PRO</span>
            </button>
            <div className="ck-topbar-center">CREATIVE STUDIO · EDIT WITH INTENT</div>
            <div className="ck-topbar-actions">
              <span className="ck-studio-label">CREATOR EDITION</span>
              <button className="ck-icon-button" aria-label="Open settings" onClick={() => setSettingsOpen(true)}><Settings2 size={18} /></button>
            </div>
          </header>
          <div className="ck-app-body">
            <aside className="ck-sidebar">
              <button className="ck-create-button" onClick={startNew}><Plus size={18} /> Create project</button>
              <div className="ck-sidebar-label">WORKSPACE</div>
              {navigation.map(({ label, icon: Icon }) => (
                <button type="button" key={label} className={'ck-side-link ' + (tab === label ? 'active' : '')} onClick={() => { setPlaying(false); setTab(label); setMobilePanelOpen(label === 'Edit'); if (label === 'Edit') setPanel('Media'); }}>
                  <Icon size={18} /><span>{label}</span>
                </button>
              ))}
              <div className="ck-sidebar-foot"><span className="ck-avatar">K</span><span><b>Creator workspace</b><small>CAP PRO</small></span><MoreHorizontal size={17} /></div>
            </aside>

            {tab === 'Home' && (
              <main className="ck-content ck-home">
                <div className="ck-quick-tools" aria-label="Quick tools">
                  <button type="button" onClick={startNew}><Plus size={21} /><b>New project</b><small>Start an edit</small></button>
                  <button type="button" onClick={() => setTab('Templates')}><Clapperboard size={21} /><b>Templates</b><small>Explore styles</small></button>
                  <button type="button" onClick={() => inputRef.current?.click()}><Upload size={21} /><b>Import media</b><small>Photos & videos</small></button>
                  <button type="button" onClick={() => setTab('AI Lab')}><Sparkles size={21} /><b>AI Lab</b><small>Editing helpers</small></button>
                </div>
                <div className="ck-home-heading">
                  <div><span className="ck-eyebrow">MADE FOR EVERY KIND OF CREATOR</span><h1>Ideas in. Iconic edits out.</h1><p>Start fast with ready-made styles. Go deeper with a timeline that puts you in control.</p></div>
                  <button className="ck-primary-button" onClick={startNew}><Plus size={17} /> New project</button>
                </div>
                <div className="ck-home-actions">
                  <button className="ck-create-tile" onClick={startNew}>
                    <span className="ck-create-icon"><Plus size={25} /></span><b>Start creating</b><small>Bring your footage and ideas into the editor</small>
                  </button>
                  <button className="ck-create-tile secondary" onClick={() => setTab('Templates')}>
                    <span className="ck-create-icon"><Clapperboard size={23} /></span><b>Explore styles</b><small>Find a fresh direction for your next video</small>
                  </button>
                </div>
                <section className="ck-audience-section">
                  <div className="ck-audience-heading"><span className="ck-eyebrow">ONE STUDIO. EVERY STYLE.</span><h2>Choose your creative lane.</h2><p>Keep it quick, make it expressive, or take control of every detail.</p></div>
                  <div className="ck-audience-grid">
                    <button className="ck-audience-card quick" onClick={startNew}><span className="ck-audience-icon"><Sparkles size={21} /></span><span className="ck-audience-copy"><b>Quick Creator</b><small>Get from idea to edit in a few taps.</small></span><span className="ck-audience-arrow">↗</span></button>
                    <button className="ck-audience-card style" onClick={() => setTab('Templates')}><span className="ck-audience-icon"><Clapperboard size={21} /></span><span className="ck-audience-copy"><b>Style Explorer</b><small>Discover looks, moods and video formats.</small></span><span className="ck-audience-arrow">↗</span></button>
                    <button className="ck-audience-card precision" onClick={() => { setTab('Edit'); setPanel('Layers'); setMobilePanelOpen(true); }}><span className="ck-audience-icon"><Layers size={21} /></span><span className="ck-audience-copy"><b>Precision Editor</b><small>Work with your clips, audio and timeline.</small></span><span className="ck-audience-arrow">↗</span></button>
                  </div>
                </section>
                <section className="ck-home-section">
                  <div className="ck-section-heading"><div><h2>Current project</h2><p>Your active project on this device</p></div><button onClick={() => setTab('Library')}>Open library <ChevronLeft size={14} /></button></div>
                  {clips.length ? (
                    <button className="ck-recent-project" onClick={() => { setTab('Edit'); setPanel('Media'); setMobilePanelOpen(true); }}>
                      <span className="ck-recent-thumb"><Film size={25} /></span>
                      <span className="ck-recent-copy"><b>{project}</b><small>{clips.length} timeline segment(s) · {saveState}</small></span>
                      <span className="ck-open-project">Open project</span>
                    </button>
                  ) : (
                    <div className="ck-empty-state"><FolderOpen size={29} /><b>No recent projects</b><span>Your edits will appear here during this session.</span></div>
                  )}
                </section>
                <section className="ck-home-section">
                  <div className="ck-section-heading"><div><h2>Made for your next edit</h2><p>Template inspiration</p></div><button onClick={() => setTab('Templates')}>View all <ChevronLeft size={14} /></button></div>
                  <div className="ck-template-row">
                    {templates.slice(0, 4).map((item) => (
                      <button className="ck-template-card" key={item.name} onClick={() => { setCategory(item.tags[0]); setTab('Templates'); }}>
                        <span className={'ck-template-art ' + item.tone}><span className="ck-template-art-kicker">{item.group.toUpperCase()}</span><Play size={20} fill="currentColor" /><small>{item.duration}</small></span>
                        <b>{item.name}</b><small>{item.group}</small>
                      </button>
                    ))}
                  </div>
                </section>
              </main>
            )}

            {tab === 'Templates' && (
              <main className="ck-content">
                <div className="ck-page-heading"><div><span className="ck-eyebrow">DISCOVER</span><h1>Templates</h1><p>Browse editing ideas and visual styles.</p></div><button className="ck-secondary-button" onClick={startNew}><Plus size={16} /> Start with media</button></div>
                <label className="ck-search"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search templates, styles and moods" /></label>
                <div className="ck-category-strip">{categories.map((item) => <button key={item} className={category === item ? 'active' : ''} onClick={() => setCategory(item)}>{item}</button>)}</div>
                {category === 'Following' ? (
                  <div className="ck-empty-state"><UserRound size={27} /><b>No followed creators yet</b><span>Templates from creators you follow will appear here when creator profiles are available.</span><button className="ck-secondary-button" onClick={() => { setCategory('For you'); setQuery(''); }}>Explore For you</button></div>
                ) : filteredTemplates.length ? (
                  <div className="ck-template-grid">{filteredTemplates.map((item) => (
                    <button className="ck-template-card" key={item.name} onClick={() => applyTemplate(item)}><span className={'ck-template-art ' + item.tone}><span className="ck-template-art-kicker">{item.group.toUpperCase()}</span><Play size={21} fill="currentColor" /><small>{item.duration}</small></span>
                        <b>{item.name}</b><small>{item.group} · Apply preset</small>
                    </button>
                  ))}</div>
                ) : (
                  <div className="ck-empty-state"><Search size={27} /><b>No matching templates</b><span>Try another category or search term.</span><button className="ck-secondary-button" onClick={() => { setCategory('For you'); setQuery(''); }}>Clear filters</button></div>
                )}
              </main>
            )}

            {tab === 'AI Lab' && (
              <main className="ck-content">
                <div className="ck-page-heading"><div><span className="ck-eyebrow">CREATIVE TOOLS</span><h1>AI Lab</h1><p>One-tap helpers for your current edit.</p></div><Sparkles size={30} /></div>
                <div className="ck-ai-notice">Model-powered generation is not connected yet. These three free, on-device helpers are working editing presets—not claims of AI generation.</div>
                <div className="ck-ai-grid">
                  <button type="button" className="ck-ai-card ck-ai-action" onClick={() => runSmartTool('reframe')}><Crop size={20} /><b>Smart Reframe</b><small>Apply vertical 9:16 framing and Fill crop.</small><span>Run local tool ↗</span></button>
                  <button type="button" className="ck-ai-card ck-ai-action" onClick={() => runSmartTool('enhance')}><Sparkles size={20} /><b>Quick Enhance</b><small>Apply a balanced brightness, contrast and color preset.</small><span>Run local tool ↗</span></button>
                  <button type="button" className="ck-ai-card ck-ai-action" onClick={() => runSmartTool('caption')}><Type size={20} /><b>Caption Starter</b><small>Add an editable animated caption to your clip.</small><span>Run local tool ↗</span></button>
                </div>
                <div className="ck-ai-notice">For true AI captions, background removal, generative video and speech cleanup, a model service still needs to be connected. No paid API has been added.</div>
              </main>
            )}

            {tab === 'Library' && (
              <main className="ck-content">
                <div className="ck-page-heading"><div><span className="ck-eyebrow">YOUR MEDIA</span><h1>Library</h1><p>Media stored with your saved project on this device.</p></div><button className="ck-primary-button" onClick={() => inputRef.current?.click()}><Upload size={16} /> Import media</button></div>
                <label className="ck-search ck-library-search"><Search size={18} /><input value={librarySearch} onChange={(event) => setLibrarySearch(event.target.value)} placeholder="Search projects, photos and videos" /></label>
                <div className="ck-category-strip ck-library-filters">{(['All', 'Video', 'Photo', 'Projects'] as const).map((item) => <button key={item} className={libraryFilter === item ? 'active' : ''} onClick={() => setLibraryFilter(item)}>{item}</button>)}</div>
                {(libraryFilter === 'All' || libraryFilter === 'Projects') && <section className="ck-home-section">
                  <div className="ck-section-heading"><div><h2>Saved projects</h2><p>Open or remove edits stored on this device.</p></div><span>{savedProjects.length} project(s)</span></div>
                  {savedProjects.filter((item) => (item.project + ' ' + item.clipCount).toLowerCase().includes(librarySearch.trim().toLowerCase())).length ? <div className="ck-library-list">{savedProjects.filter((item) => (item.project + ' ' + item.clipCount).toLowerCase().includes(librarySearch.trim().toLowerCase())).map((item) => <div className="ck-saved-project-row" key={item.id}><button type="button" onClick={() => openSavedProject(item.id)}><span className="ck-library-icon"><Film size={19} /></span><span className="ck-library-copy"><b>{item.project}</b><small>{item.clipCount} clip(s){item.hasMusic ? ' + music' : ''} · {item.updatedAt ? new Date(item.updatedAt).toLocaleString() : 'Saved on this device'}</small></span><span>Open</span></button><button type="button" className="ck-icon-button" aria-label={'Delete ' + item.project} onClick={() => removeSavedProject(item.id)}><Trash2 size={15} /></button></div>)}</div> : <div className="ck-empty-state"><FolderOpen size={24} /><b>No matching saved projects</b><span>Saved edits from this device appear here.</span></div>}
                </section>}
                {(libraryFilter === 'All' || libraryFilter === 'Video' || libraryFilter === 'Photo') && <section className="ck-home-section">
                  <div className="ck-section-heading"><div><h2>Project media</h2><p>{filteredLibraryClips.length} item(s) in the active project</p></div><button type="button" onClick={() => inputRef.current?.click()}>Add media <Plus size={14} /></button></div>
                  <div className="ck-library-list">{filteredLibraryClips.map((clip) => (
                    <button key={clip.id} onClick={() => { setSelected(clip.id); setTab('Edit'); setPanel('Media'); setMobilePanelOpen(true); }}>
                      <span className="ck-library-icon">{clip.kind === 'image' ? <ImageIcon size={19} /> : <Film size={19} />}</span><span className="ck-library-copy"><b>{clip.name}</b><small>{clip.kind === 'image' ? 'Still image' : fmt(clip.duration) + ' · Video'}</small></span><ChevronLeft size={17} />
                    </button>
                  ))}</div>
                  {!filteredLibraryClips.length && <div className="ck-empty-state"><FolderOpen size={28} /><b>No matching media</b><span>Import a photo or video, or change the Library filter.</span><button className="ck-secondary-button" onClick={() => inputRef.current?.click()}><Upload size={15} /> Import media</button></div>}
                </section>}
              </main>
            )}

            {tab === 'Me' && (
              <main className="ck-content">
                <div className="ck-profile-card"><span className="ck-profile-avatar"><Clapperboard size={28} /></span><span className="ck-eyebrow">CREATOR WORKSPACE</span><h1>CAP PRO</h1><p>Personal editing workspace · saved on this device</p><div className="ck-profile-stat"><b>{clips.length}</b><small>Timeline segments in your active project</small></div></div>
                <section className="ck-home-section ck-profile-actions">
                  <button type="button" className="ck-secondary-button" onClick={() => { setTab('Edit'); setPanel('Media'); setMobilePanelOpen(true); }}> <Film size={16} /> Open editor</button>
                  <button type="button" className="ck-secondary-button" onClick={() => setTab('Library')}><ImageIcon size={16} /> Open media library</button>
                  <button type="button" className="ck-secondary-button" onClick={() => setSettingsOpen(true)}><Settings2 size={16} /> Preferences & appearance</button>
                  <button type="button" className="ck-secondary-button" onClick={startNew}><Plus size={16} /> Create new project</button>
                </section>
              </main>
            )}
          </div>
          <nav className="ck-mobile-nav" aria-label="Main navigation">{navigation.map(({ label, icon: Icon }) => <button type="button" key={label} className={tab === label ? 'active' : ''} aria-current={tab === label ? 'page' : undefined} onClick={() => { setPlaying(false); setTab(label); setMobilePanelOpen(label === 'Edit'); if (label === 'Edit') setPanel('Media'); }}><Icon size={19} /><span>{label === 'AI Lab' ? 'AI Lab' : label}</span></button>)}</nav>
        </>
      ) : projectImportStage ? (
        <main className="ck-import-stage">
          <header className="ck-import-stage-header">
            <button type="button" className="ck-back-button" onClick={() => { setProjectImportStage(false); setTab('Home'); setNotice(''); }}><ChevronLeft size={18} /> Projects</button>
            <span className="ck-import-stage-brand"><Clapperboard size={18} /> CAP PRO</span>
          </header>
          <section className="ck-import-stage-content">
            <span className="ck-import-stage-kicker">NEW PROJECT</span>
            <h1>Choose your media</h1>
            <p>Select photos or videos to start editing. You can add more at any time.</p>
            <button type="button" className="ck-import-plus-card" onClick={() => inputRef.current?.click()}>
              <span className="ck-import-plus-circle"><Plus size={36} strokeWidth={2.2} /></span>
              <b>Add photos & videos</b>
              <small>Choose one or multiple files from your device</small>
            </button>
            <div className="ck-import-supported"><ImageIcon size={16} /> Photos <span>·</span> <Film size={16} /> Videos</div>
          </section>
        </main>
      ) : (
        <main className={'ck-editor ' + (editorMode === 'pro' ? 'pro-mode' : 'simple-mode')}>
          <header className="ck-editor-topbar">
            <button type="button" className="ck-back-button" onClick={() => { setPlaying(false); setMobilePanelOpen(false); setTab('Home'); }}><ChevronLeft size={18} /> Projects</button>
            <span className="ck-editor-divider" />
            <input value={project} onChange={(event) => setProject(event.target.value)} aria-label="Project name" />
            <span className="ck-save-state"><Check size={14} /> {saveState}</span>
            <button className="ck-secondary-button ck-export-settings-button" onClick={() => setExportSettingsOpen(true)} disabled={exporting}><Settings2 size={15} /> Export setup</button>
            {exportUrl && <a className="ck-secondary-button" href={exportUrl} download={(project || 'cap-pro-edit').replace(/[^a-z0-9-_]/gi, '-') + '.webm'} style={{ textDecoration: 'none' }} aria-label="Save exported video"><Download size={15} /> Save video</a>}
            <button className="ck-export-button" onClick={exportTimeline} disabled={!clips.length || exporting}><Download size={16} />{exporting ? 'Exporting ' + exportProgress + '%' : 'Export'}</button>
          </header>

          <div className="ck-editor-main">
            <aside className="ck-tool-rail" aria-label="Editing tools">
              {(editorMode === 'simple'
                ? ([['Media', Film], ['Audio', Music2], ['Text', Type], ['Crop', Crop], ['Speed', Gauge], ['Color', Sparkles], ['Effects', Sparkles], ['Fade', Waves], ['Layers', Layers], ['More', MoreHorizontal]] as const)
                : ([['Media', Film], ['Audio', Music2], ['Text', Type], ['Crop', Crop], ['Speed', Gauge], ['Color', Sparkles], ['Effects', Sparkles], ['Fade', Waves], ['Layers', Layers], ['More', MoreHorizontal]] as const)
              ).map(([label, Icon]) => (
                <button type="button" key={label} aria-label={label === 'Media' ? 'Add media' : label + ' tools'} aria-pressed={label !== 'Media' && (panel === label || (label === 'More' && ['Crop', 'Speed', 'Color', 'Layers'].includes(panel)))} className={(label !== 'Media' && (panel === label || (label === 'More' && ['Crop', 'Speed', 'Color', 'Layers'].includes(panel)))) ? 'active' : ''} onClick={() => { if (label === 'Media') { setMobilePanelOpen(false); inputRef.current?.click(); return; } setPanel(label); setMobilePanelOpen(true); }} title={label === 'Media' ? 'Add photos or videos' : (label === 'Layers' ? 'Trim' : label) + ' tools'}>{label === 'Media' ? <Plus size={23} strokeWidth={2.5} /> : <Icon size={19} />}<span>{label === 'Media' ? 'Add' : label === 'Layers' ? 'Trim' : label}</span></button>
              ))}
            </aside>

            <section className="ck-preview-area">
              <div className="ck-preview-toolbar"><span>PREVIEW</span><span>{active ? fmt(time) + ' / ' + fmt(active.end) : '00:00 / 00:00'}</span></div>
              <div className="ck-preview-stage">
                {active ? (
                  <>
                    <div className={'ck-preview-frame' + (active.ratio !== 'Original' ? ' has-ratio' : '')} style={active.ratio === 'Original' ? (clips[0]?.sourceWidth && clips[0]?.sourceHeight ? { aspectRatio: clips[0].sourceWidth + ' / ' + clips[0].sourceHeight } : undefined) : { aspectRatio: active.ratio === '9:16' ? '9 / 16' : active.ratio === '1:1' ? '1 / 1' : '16 / 9' }}>
                      {active.kind === 'image' ? <img className="ck-preview-image" src={active.url} alt={active.name} style={{ objectFit: active.cropMode === 'Fill' ? 'cover' : 'contain', opacity: Math.min(1, active.fadeIn ? Math.max(0, (time - active.start) / active.speed / active.fadeIn) : 1, active.fadeOut ? Math.max(0, ((active.end - time) / active.speed) / active.fadeOut) : 1) * activeMotion.opacity / 100 * activeTransition.opacity, filter: getClipFilter(active) + (activeTransition.blur ? ` blur(${activeTransition.blur}px)` : ''), transform: `translate(${active.positionX || 0}%, ${active.positionY || 0}%) translateX(${activeTransition.offset}%) rotate(${activeMotion.rotation + (active.rotation || 0)}deg) scale(${activeMotion.scale / 100 * activeTransition.scale})`, transformOrigin: 'center' }} /> : <video ref={videoRef} playsInline onClick={() => setPlaying(!playing)} style={{ objectFit: active.cropMode === 'Fill' ? 'cover' : 'contain', opacity: Math.min(1, active.fadeIn ? Math.max(0, (time - active.start) / active.speed / active.fadeIn) : 1, active.fadeOut ? Math.max(0, ((active.end - time) / active.speed) / active.fadeOut) : 1) * activeMotion.opacity / 100 * activeTransition.opacity, filter: getClipFilter(active) + (activeTransition.blur ? ` blur(${activeTransition.blur}px)` : ''), transform: `translate(${active.positionX || 0}%, ${active.positionY || 0}%) translateX(${activeTransition.offset}%) rotate(${activeMotion.rotation + (active.rotation || 0)}deg) scale(${activeMotion.scale / 100 * activeTransition.scale})`, transformOrigin: 'center' }} />}
                      {active.text && <div className={'ck-video-text ' + (active.textPosition || 'Bottom') + ' motion-' + (active.textAnimation || 'None')} style={{ fontSize: (active.textSize || 42) + 'px' }}>{active.text}</div>}
                    </div>
                  </>
                ) : (
                  <div className="ck-no-media"><span className="ck-no-media-icon"><Film size={31} /></span><b>Your preview</b><small>Bring in photos or videos to start editing.</small><button className="ck-primary-button" onClick={() => inputRef.current?.click()}><Upload size={16} /> Add media</button></div>
                )}
              </div>
              <div className="ck-preview-controls">
                <button onClick={() => seek(active?.start || 0)} aria-label="Go to clip start"><RotateCcw size={16} /></button>
                <button className="ck-main-play" onClick={() => setPlaying(!playing)} disabled={!active} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={18} /> : <Play size={18} fill="currentColor" />}</button>
                <button onClick={() => seek(active?.end || 0)} aria-label="Go to clip end"><Check size={16} /></button>
                <input aria-label="Preview position" type="range" min={active?.start || 0} max={active?.end || 1} step="0.01" value={active ? Math.min(time, active.end) : 0} onChange={(event) => seek(Number(event.target.value))} disabled={!active} />
                <span>{active ? fmt(Math.max(0, active.end - time)) : '00:00'}</span>
              </div>
            </section>

            <aside className={'ck-inspector' + (mobilePanelOpen ? ' mobile-open' : '')}>
              <div className="ck-inspector-heading"><b>{panel === 'Layers' ? 'Trim' : panel}</b><span>{active ? 'Clip properties' : 'No clip selected'}</span><button className="ck-inspector-close" onClick={() => setMobilePanelOpen(false)} aria-label="Close tools"><X size={16} /></button></div>
              {panel === 'More' && (
                <div className="ck-inspector-content ck-more-tools">
                  <p className="ck-inspector-note">Start with the essentials. Open an advanced tool whenever you need more control.</p>
                  <button className="ck-more-tool-card" onClick={() => setPanel('Crop')}><span className="ck-more-tool-icon"><Crop size={18} /></span><span><b>Canvas & crop</b><small>Aspect ratio, Fit and Fill</small></span><ChevronLeft size={16} /></button>
                  <button className="ck-more-tool-card" onClick={() => setPanel('Speed')}><span className="ck-more-tool-icon"><Gauge size={18} /></span><span><b>Speed control</b><small>Slow motion and fast motion</small></span><ChevronLeft size={16} /></button>
                  <button className="ck-more-tool-card" onClick={() => setPanel('Color')}><span className="ck-more-tool-icon"><Sparkles size={18} /></span><span><b>Color adjustment</b><small>Brightness, contrast and saturation</small></span><ChevronLeft size={16} /></button>
                  <button className="ck-more-tool-card" onClick={() => setPanel('Fade')}><span className="ck-more-tool-icon"><Waves size={18} /></span><span><b>Fade controls</b><small>Smooth clip picture and sound starts and ends</small></span><ChevronLeft size={16} /></button>
                  <button className="ck-more-tool-card" onClick={() => setPanel('Motion')}><span className="ck-more-tool-icon"><Sparkles size={18} /></span><span><b>Keyframe motion</b><small>Animate scale, rotation and opacity over time</small></span><ChevronLeft size={16} /></button>
                  <button className="ck-more-tool-card" onClick={() => setPanel('Transitions')}><span className="ck-more-tool-icon"><Waves size={18} /></span><span><b>Clip transitions</b><small>Fade, zoom, slide and blur entrances</small></span><ChevronLeft size={16} /></button>
                  <button className="ck-more-tool-card" onClick={() => setPanel('Layers')}><span className="ck-more-tool-icon"><Layers size={18} /></span><span><b>Trim & clip tools</b><small>Adjust start and end points</small></span><ChevronLeft size={16} /></button>
                  <div className="ck-shortcut-help"><b>Keyboard shortcuts</b><span>Space · Play / pause</span><span>S · Split selected clip</span><span>Delete · Remove selected clip</span></div>
                  <button className="ck-switch-pro" onClick={() => { const nextMode = editorMode === 'simple' ? 'pro' : 'simple'; setEditorMode(nextMode); setPanel('Media'); setMobilePanelOpen(true); }}>{editorMode === 'simple' ? 'Switch to Pro layout' : 'Switch to Simple layout'}</button>
                </div>
              )}
              {panel === 'Media' && (
                <div className="ck-inspector-content">
                  <button type="button" className="ck-add-media-button" onClick={() => inputRef.current?.click()}><span className="ck-add-media-plus"><Plus size={21} /></span><span><b>Add media</b><small>Photos & videos</small></span></button>
                  <p className="ck-inspector-note">Add more JPG, PNG, WebP photos and browser-supported videos whenever you need them.</p>
                  <div className="ck-inspector-label">PROJECT MEDIA</div>
                  {clips.map((clip) => <button key={clip.id} className={'ck-media-item ' + (active?.id === clip.id ? 'active' : '')} onClick={() => { setSelected(clip.id); setPlaying(false); }}><Film size={16} /><span><b>{clip.name}</b><small>{fmt(Math.max(0, clip.end - clip.start))}</small></span></button>)}
                  {!clips.length && <div className="ck-inspector-empty">No media imported yet.</div>}
                </div>
              )}
              {panel === 'Audio' && (
                <div className="ck-inspector-content">
                  {active ? <label className="ck-control-label">Clip volume <b>{Math.round(active.volume * 100)}%</b><input type="range" min="0" max="1" step="0.01" value={active.volume} onChange={(event) => { const value = Number(event.target.value); patch(active.id, { volume: value }); if (videoRef.current) videoRef.current.volume = value; }} /></label> : <div className="ck-inspector-empty">Select a clip to adjust its volume.</div>}
                  <button className="ck-import-button" onClick={() => audioInputRef.current?.click()}><Music2 size={17} /> {music ? 'Replace music track' : 'Add music track'}</button>
                  {music ? (
                    <>
                      <div className="ck-media-item active"><Music2 size={16} /><span><b>{music.name}</b><small>{fmt(music.duration)}</small></span></div>
                      <label className="ck-control-label">Music volume <b>{Math.round(music.volume * 100)}%</b><input type="range" min="0" max="1" step="0.01" value={music.volume} onChange={(event) => setMusic((old) => old ? { ...old, volume: Number(event.target.value) } : old)} /></label>
                      <label className="ck-control-label">Music fade in <b>{(music.fadeIn || 0).toFixed(1)}s</b><input type="range" min="0" max="5" step="0.1" value={music.fadeIn || 0} onChange={(event) => setMusic((old) => old ? { ...old, fadeIn: Number(event.target.value) } : old)} /></label>
                      <label className="ck-control-label">Music fade out <b>{(music.fadeOut || 0).toFixed(1)}s</b><input type="range" min="0" max="5" step="0.1" value={music.fadeOut || 0} onChange={(event) => setMusic((old) => old ? { ...old, fadeOut: Number(event.target.value) } : old)} /></label>
                      <button className="ck-secondary-button" onClick={() => setMusic((old) => old ? { ...old, fadeIn: 0, fadeOut: 0 } : old)}>Reset music fades</button>
                      <button className="ck-secondary-button" onClick={() => { setMusic(null); setNotice('Music track removed.'); }}><Trash2 size={14} /> Remove music</button>
                    </>
                  ) : <div className="ck-inspector-empty">No music track. Add an audio file to place it across the full video timeline.</div>}
                  <p className="ck-inspector-note">Music is aligned to the selected clip's position during preview, loops to cover the project, and its fade-in and fade-out are included in full-timeline export.</p>
                </div>
              )}
              {panel === 'Text' && (
                <div className="ck-inspector-content">
                  {active ? <>
                    <label className="ck-control-label">Text overlay<input className="ck-text-input" value={textDraft} onChange={(event) => setTextDraft(event.target.value)} placeholder="Type your text" /></label>
                    <button className="ck-apply-button" onClick={applyText}>Apply text</button>
                    <label className="ck-control-label">Text size <b>{active.textSize || 42}px</b><input type="range" min="18" max="84" step="1" value={active.textSize || 42} onChange={(event) => patch(active.id, { textSize: Number(event.target.value) })} /></label>
                    <div className="ck-inspector-label">TEXT POSITION</div>
                    <div className="ck-option-grid">{(['Top', 'Center', 'Bottom'] as const).map((position) => <button key={position} className={active.textPosition === position ? 'active' : ''} onClick={() => patch(active.id, { textPosition: position })}>{position}</button>)}</div>
                    <div className="ck-inspector-label">MOTION GRAPHICS</div>
                    <div className="ck-option-grid">{(['None', 'Fade', 'Pop', 'Slide'] as const).map((animation) => <button key={animation} className={(active.textAnimation || 'None') === animation ? 'active' : ''} onClick={() => patch(active.id, { textAnimation: animation })}>{animation}</button>)}</div>
                    <p className="ck-inspector-note">Motion presets animate the text overlay in preview and in the rendered export. Use None for a static title.</p>
                  </> : <div className="ck-inspector-empty">Select a clip to add text.</div>}
                </div>
              )}
              {panel === 'Crop' && (
                <div className="ck-inspector-content">
                  {active ? <>
                    <div className="ck-inspector-label">CANVAS RATIO</div>
                    <div className="ck-option-grid">{['Original', '9:16', '16:9', '1:1'].map((ratio) => <button key={ratio} className={active.ratio === ratio ? 'active' : ''} onClick={() => patch(active.id, { ratio })}>{ratio}</button>)}</div>
                    <div className="ck-inspector-label">FRAME CROP</div>
                    <div className="ck-option-grid">{(['Fit', 'Fill'] as const).map((mode) => <button key={mode} className={active.cropMode === mode ? 'active' : ''} onClick={() => patch(active.id, { cropMode: mode })}>{mode === 'Fit' ? 'Fit whole video' : 'Fill / crop edges'}</button>)}</div>
                    <div className="ck-inspector-label">FRAME POSITION</div>
                    <label className="ck-control-label">Horizontal <b>{active.positionX || 0}%</b><input type="range" min="-50" max="50" step="1" value={active.positionX || 0} onChange={(event) => patch(active.id, { positionX: Number(event.target.value) })} /></label>
                    <label className="ck-control-label">Vertical <b>{active.positionY || 0}%</b><input type="range" min="-50" max="50" step="1" value={active.positionY || 0} onChange={(event) => patch(active.id, { positionY: Number(event.target.value) })} /></label>
                    <div className="ck-inspector-label">ROTATION</div>
                    <div className="ck-option-grid">{([0, 90, 180, 270] as const).map((angle) => <button key={angle} className={(active.rotation || 0) === angle ? 'active' : ''} onClick={() => patch(active.id, { rotation: angle })}>{angle}°</button>)}</div>
                    <button className="ck-secondary-button" onClick={() => patch(active.id, { positionX: 0, positionY: 0, rotation: 0 })}>Reset framing & rotation</button>
                    <p className="ck-inspector-note">Position and rotation are non-destructive. These controls update the live preview and full-timeline export together.</p>
                  </> : <div className="ck-inspector-empty">Select a clip to set the canvas ratio.</div>}
                </div>
              )}
              {panel === 'Color' && (
                <div className="ck-inspector-content">
                  {active ? <>
                    <label className="ck-control-label">Brightness <b>{active.brightness ?? 100}%</b><input type="range" min="50" max="150" step="1" value={active.brightness ?? 100} onChange={(event) => patch(active.id, { brightness: Number(event.target.value) })} /></label>
                    <label className="ck-control-label">Contrast <b>{active.contrast ?? 100}%</b><input type="range" min="50" max="150" step="1" value={active.contrast ?? 100} onChange={(event) => patch(active.id, { contrast: Number(event.target.value) })} /></label>
                    <label className="ck-control-label">Saturation <b>{active.saturation ?? 100}%</b><input type="range" min="0" max="200" step="1" value={active.saturation ?? 100} onChange={(event) => patch(active.id, { saturation: Number(event.target.value) })} /></label>
                    <button className="ck-secondary-button" onClick={() => patch(active.id, { brightness: 100, contrast: 100, saturation: 100 })}>Reset color</button>
                    <p className="ck-inspector-note">Basic non-destructive color adjustments apply to preview and export.</p>
                  </> : <div className="ck-inspector-empty">Select a clip to adjust color.</div>}
                </div>
              )}
              {panel === 'Effects' && (
                <div className="ck-inspector-content ck-effects-panel">
                  {active ? <>
                    <div className="ck-inspector-label">CREATIVE FILTERS <span>{active.effect || 'Original'}</span></div>
                    <div className="ck-effect-grid">
                      {effectPresets.map((preset) => (
                        <button type="button" key={preset.name} className={'ck-effect-option' + ((active.effect || 'Original') === preset.name ? ' active' : '')} aria-pressed={(active.effect || 'Original') === preset.name} onClick={() => patch(active.id, { effect: preset.name })}>
                          <span className="ck-effect-swatch" style={{ filter: getEffectFilter(preset.name, 100) }} />
                          <b>{preset.name}</b>
                        </button>
                      ))}
                    </div>
                    <label className="ck-control-label">Effect intensity <b>{active.effectIntensity ?? 100}%</b><input type="range" min="0" max="100" step="1" value={active.effectIntensity ?? 100} onChange={(event) => patch(active.id, { effectIntensity: Number(event.target.value) })} /></label>
                    <p className="ck-inspector-note">{effectPresets.find((item) => item.name === (active.effect || 'Original'))?.description}. Filters are editable per clip and included in the preview and rendered export.</p>
                    <button className="ck-secondary-button" onClick={() => patch(active.id, { effect: 'Original', effectIntensity: 100 })}>Reset effect</button>
                  </> : <div className="ck-inspector-empty">Select a clip to apply creative filters.</div>}
                </div>
              )}
              {panel === 'Speed' && (
                <div className="ck-inspector-content">
                  {active ? <>
                    <div className="ck-inspector-label">PLAYBACK SPEED</div>
                    <div className="ck-option-grid">{[0.5, 0.75, 1, 1.25, 1.5, 2].map((speed) => <button key={speed} className={Math.abs(active.speed - speed) < 0.001 ? 'active' : ''} onClick={() => { patch(active.id, { speed }); if (videoRef.current) videoRef.current.playbackRate = speed; }}>{speed}×</button>)}</div>
                    <label className="ck-control-label">Fine speed <b>{active.speed.toFixed(2)}×</b><input type="range" min="0.25" max="4" step="0.05" value={active.speed} onChange={(event) => { const speed = Number(event.target.value); patch(active.id, { speed }); if (videoRef.current) videoRef.current.playbackRate = speed; }} /></label>
                    <p className="ck-inspector-note">Set any speed from 0.25× slow motion to 4× fast motion. The selected clip's timing updates in preview and full-timeline export.</p>
                  </> : <div className="ck-inspector-empty">Select a clip to adjust speed.</div>}
                </div>
              )}
              {panel === 'Fade' && (
                <div className="ck-inspector-content">
                  {active ? <>
                    <div className="ck-inspector-label">CLIP FADE</div>
                    <label className="ck-control-label">Fade in <b>{(active.fadeIn || 0).toFixed(1)}s</b><input type="range" min="0" max="2" step="0.1" value={active.fadeIn || 0} onChange={(event) => patch(active.id, { fadeIn: Number(event.target.value) })} /></label>
                    <label className="ck-control-label">Fade out <b>{(active.fadeOut || 0).toFixed(1)}s</b><input type="range" min="0" max="2" step="0.1" value={active.fadeOut || 0} onChange={(event) => patch(active.id, { fadeOut: Number(event.target.value) })} /></label>
                    <button className="ck-secondary-button" onClick={() => patch(active.id, { fadeIn: 0, fadeOut: 0 })}>Reset fades</button>
                    <p className="ck-inspector-note">Fades apply to the selected clip's picture and source audio in preview and full-timeline export. Values are measured in seconds.</p>
                  </> : <div className="ck-inspector-empty">Select a clip to adjust fades.</div>}
                </div>
              )}
              {panel === 'Transitions' && (
                <div className="ck-inspector-content">
                  {active ? <>
                    <div className="ck-inspector-label">CLIP ENTRANCE TRANSITION</div>
                    <div className="ck-option-grid">{(['None', 'Fade', 'Zoom', 'Slide Left', 'Slide Right', 'Blur'] as TransitionName[]).map((transition) => <button key={transition} className={(active.transitionIn || 'None') === transition ? 'active' : ''} onClick={() => patch(active.id, { transitionIn: transition })}>{transition}</button>)}</div>
                    <label className="ck-control-label">Duration <b>{(active.transitionDuration ?? 0.6).toFixed(1)}s</b><input type="range" min="0.1" max="3" step="0.1" value={active.transitionDuration ?? 0.6} onChange={(event) => patch(active.id, { transitionDuration: Number(event.target.value) })} /></label>
                    <button className="ck-secondary-button" onClick={() => patch(active.id, { transitionIn: 'None', transitionDuration: 0.6 })}>Reset transition</button>
                    <p className="ck-inspector-note">This transition animates the selected clip as it enters. The same motion is rendered in the preview and full-timeline export. It is a clip entrance effect, not a cross-dissolve between two overlapping tracks.</p>
                  </> : <div className="ck-inspector-empty">Select a clip to add an entrance transition.</div>}
                </div>
              )}
              {panel === 'Motion' && (
                <div className="ck-inspector-content">
                  {active ? <>
                    <div className="ck-inspector-label">KEYFRAME ANIMATION <span>{active.keyframes?.length || 0} POINT(S)</span></div>
                    <button className="ck-apply-button" onClick={addMotionKeyframe}>＋ Add / update keyframe at {fmt(motionElapsed)}</button>
                    <label className="ck-control-label">Scale <b>{Math.round(activeMotion.scale)}%</b><input type="range" min="25" max="200" step="1" value={Math.round(activeMotion.scale)} onChange={(event) => updateMotionKeyframe(active.id, 'scale', Number(event.target.value))} /></label>
                    <label className="ck-control-label">Rotation <b>{Math.round(activeMotion.rotation)}°</b><input type="range" min="-180" max="180" step="1" value={Math.round(activeMotion.rotation)} onChange={(event) => updateMotionKeyframe(active.id, 'rotation', Number(event.target.value))} /></label>
                    <label className="ck-control-label">Opacity <b>{Math.round(activeMotion.opacity)}%</b><input type="range" min="0" max="100" step="1" value={Math.round(activeMotion.opacity)} onChange={(event) => updateMotionKeyframe(active.id, 'opacity', Number(event.target.value))} /></label>
                    <button className="ck-secondary-button" onClick={removeMotionKeyframe} disabled={!hasMotionKeyframe}>Remove keyframe at playhead</button>
                    <button className="ck-secondary-button" onClick={() => patch(active.id, { keyframes: [] })} disabled={!active.keyframes?.length}>Clear all keyframes</button>
                    <p className="ck-inspector-note">Move the playhead to another moment, then add another keyframe with different values. CAP PRO smoothly interpolates scale, rotation and opacity between keyframes in preview and export.</p>
                  </> : <div className="ck-inspector-empty">Select a clip to animate its motion.</div>}
                </div>
              )}
              {panel === 'Layers' && (
                <div className="ck-inspector-content">
                  {active ? (
                    <>
                      <div className="ck-inspector-label">TRIM SELECTED CLIP</div>
                      <label className="ck-control-label">
                        Start <b>{fmt(active.start)}</b>
                        <input
                          type="range"
                          min="0"
                          max={Math.max(0, active.end - 0.1)}
                          step="0.1"
                          value={active.start}
                          onChange={(event) => {
                            const start = Math.min(Number(event.target.value), active.end - 0.1);
                            patch(active.id, { start });
                            if (active.kind === 'image') setTime(start);
                            else if (videoRef.current && videoRef.current.currentTime < start) {
                              videoRef.current.currentTime = start;
                              setTime(start);
                            }
                          }}
                        />
                      </label>
                      <label className="ck-control-label">
                        End <b>{fmt(active.end)}</b>
                        <input
                          type="range"
                          min={Math.min(active.kind === 'image' ? 30 : active.duration, active.start + 0.1)}
                          max={active.kind === 'image' ? 30 : active.duration}
                          step="0.1"
                          value={active.end}
                          onChange={(event) => {
                            const end = Math.max(Number(event.target.value), active.start + 0.1);
                            patch(active.id, active.kind === 'image' ? { end, duration: Math.max(active.duration, end) } : { end });
                            if (active.kind === 'image') setTime(Math.min(time, end));
                            else if (videoRef.current && videoRef.current.currentTime > end) {
                              videoRef.current.currentTime = end;
                              setTime(end);
                            }
                          }}
                        />
                      </label>
                      <p className="ck-inspector-note">Adjust the in and out points. The source video stays unchanged.</p>
                    </>
                  ) : (
                    <div className="ck-inspector-empty">Select a clip to trim it.</div>
                  )}
                </div>
              )}
            </aside>
          </div>

          <section className="ck-timeline">
            <div className="ck-timeline-top">
              <div><b>Timeline</b><small>{clips.length} segment(s) · {active ? fmt(duration) : 'No media'}</small></div>
              <div className="ck-timeline-actions">
                <button onClick={undo} disabled={!canUndo} title="Undo (Ctrl/⌘ Z)" aria-label="Undo"><Undo2 size={15} /> Undo</button>
                <button onClick={redo} disabled={!canRedo} title="Redo (Ctrl/⌘ Shift Z)" aria-label="Redo"><Redo2 size={15} /> Redo</button>
                <button onClick={() => moveClip(-1)} disabled={!active || clips.findIndex((clip) => clip.id === active.id) <= 0} title="Move selected clip earlier"><ChevronLeft size={15} /> Earlier</button>
                <button onClick={() => moveClip(1)} disabled={!active || clips.findIndex((clip) => clip.id === active.id) === clips.length - 1} title="Move selected clip later">Later <ChevronLeft size={15} style={{ transform: 'rotate(180deg)' }} /></button>
                <button onClick={split} disabled={!active}><Split size={15} /> Split</button>
                <button onClick={remove} disabled={!active}><Trash2 size={15} /> Delete</button>
                <button onClick={() => setZoom((value) => Math.max(0.5, value / 1.5))} disabled={zoom <= 0.5} title="Zoom timeline out" aria-label="Zoom out"><ZoomOut size={15} /></button>
                <button onClick={() => setZoom((value) => Math.min(4, value * 1.5))} disabled={zoom >= 4} title="Zoom timeline in" aria-label="Zoom in"><ZoomIn size={15} /></button>
                <button onClick={() => inputRef.current?.click()}><Plus size={15} /> Add media</button>
              </div>
            </div>
            <div className="ck-ruler" ref={rulerRef} onClick={seekFromRuler} style={{ overflow: 'hidden', justifyContent: 'flex-start' }}><div className="ck-ruler-track" style={{ position: 'relative', height: '12px', width: timelineSeconds * pxPerSec + 'px', flex: '0 0 auto' }}>{Array.from({ length: Math.floor(timelineSeconds / tickStep) + 1 }, (_, i) => <span key={i} style={{ position: 'absolute', left: i * tickStep * pxPerSec + 'px' }}>{Math.floor((i * tickStep) / 60) + ':' + String((i * tickStep) % 60).padStart(2, '0')}</span>)}</div></div>
            <div className="ck-video-track">
              <div className="ck-track-name"><Film size={15} /><span>Video</span></div>
              <div className="ck-track-lane">
                {clips.length > 0 && <span className="ck-tl-playhead" style={{ left: 8 + playheadPx + 'px' }} />}{clips.map((clip) => <button key={clip.id} draggable className={'ck-timeline-clip ck-tl-scaled ' + (clip.id === active?.id ? 'selected' : '')} style={{ width: Math.max(44, clipSpan(clip) * pxPerSec) + 'px' }} aria-label={'Select ' + clip.name + ', ' + fmt(Math.max(0, clip.end - clip.start)) + '. Drag to reorder.'} onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', clip.id); }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); const draggedId = event.dataTransfer.getData('text/plain'); const from = clips.findIndex((item) => item.id === draggedId); const to = clips.findIndex((item) => item.id === clip.id); if (from < 0 || to < 0 || from === to) return; const reordered = [...clips]; const [moved] = reordered.splice(from, 1); reordered.splice(to, 0, moved); setClips(reordered); setSelected(moved.id); setNotice('Timeline clips reordered.'); }} onClick={() => { setSelected(clip.id); setPlaying(false); }}><b>{clip.name}</b><small>{fmt(Math.max(0, clip.end - clip.start))}</small><span className="ck-tl-thumb" style={thumbOf(clip) ? { backgroundImage: 'url(' + thumbOf(clip) + ')' } : undefined} /><span className="ck-tl-handle l" onPointerDown={(event) => startTrim(event, clip, 'start')} /><span className="ck-tl-handle r" onPointerDown={(event) => startTrim(event, clip, 'end')} /></button>)}
                {!clips.length && <span className="ck-track-placeholder">Import media to begin building your timeline</span>}
                <button type="button" className="ck-track-add-clip" onClick={() => inputRef.current?.click()} aria-label="Add another photo or video" title="Add another photo or video"><Plus size={22} strokeWidth={2.5} /></button>
              </div>
            </div>
            <div className="ck-video-track ck-audio-track">
              <div className="ck-track-name"><Music2 size={15} /><span>Audio</span></div>
              <div className="ck-track-lane">
                {music ? <button className="ck-music-clip" onClick={() => { setPanel('Audio'); setMobilePanelOpen(true); }}><b>{music.name}</b><small>{fmt(music.duration)} · project music</small></button> : <button className="ck-track-placeholder ck-add-audio" onClick={() => { setPanel('Audio'); setMobilePanelOpen(true); audioInputRef.current?.click(); }}>＋ Add a music track</button>}
              </div>
            </div>
            <div className="ck-playhead-readout"><span>PLAYHEAD <b>{fmt(time)}</b></span><small>Tap a clip to select it · Space to play / pause · S to split</small></div>
          </section>
        </main>
      )}

      {exportSettingsOpen && (
        <div className="ck-settings-backdrop" onClick={(event) => { if (event.target === event.currentTarget) setExportSettingsOpen(false); }}>
          <section className="ck-settings-sheet" role="dialog" aria-modal="true" aria-labelledby="ck-export-settings-title">
            <header className="ck-settings-header">
              <div><span className="ck-eyebrow">RENDER CONTROL</span><h2 id="ck-export-settings-title">Export setup</h2></div>
              <button className="ck-icon-button" onClick={() => setExportSettingsOpen(false)} aria-label="Close export setup"><X size={17} /></button>
            </header>
            <div className="ck-settings-row">
              <span><b>Resolution</b><small>Higher resolution creates larger files and uses more memory.</small></span>
              <div className="ck-settings-segment">
                {(['540', '720', '1080'] as const).map((value) => <button key={value} className={exportResolution === value ? 'active' : ''} onClick={() => setExportResolution(value)}>{value}p</button>)}
              </div>
            </div>
            <div className="ck-settings-row">
              <span><b>Frame rate</b><small>Choose motion smoothness for the rendered video.</small></span>
              <div className="ck-settings-segment">
                {([24, 30, 60] as const).map((value) => <button key={value} className={exportFrameRate === value ? 'active' : ''} onClick={() => setExportFrameRate(value)}>{value} fps</button>)}
              </div>
            </div>
            <div className="ck-settings-row">
              <span><b>Video quality</b><small>Higher bitrate preserves more detail.</small></span>
              <div className="ck-settings-segment">
                <button className={exportBitrate === 2500000 ? 'active' : ''} onClick={() => setExportBitrate(2500000)}>Economy</button>
                <button className={exportBitrate === 5000000 ? 'active' : ''} onClick={() => setExportBitrate(5000000)}>Standard</button>
                <button className={exportBitrate === 8000000 ? 'active' : ''} onClick={() => setExportBitrate(8000000)}>High</button>
              </div>
            </div>
            <p className="ck-settings-footnote">Output: WebM · {exportResolution}p · {exportFrameRate} fps · {Math.round(exportBitrate / 100000) / 10} Mbps. 1080p and 60 fps may be demanding on older phones.</p>
            <button className="ck-apply-button" onClick={() => setExportSettingsOpen(false)}>Apply export settings</button>
          </section>
        </div>
      )}
      {settingsOpen && (
        <div className="ck-settings-backdrop" onClick={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false); }}>
          <section className="ck-settings-sheet" role="dialog" aria-modal="true" aria-labelledby="ck-settings-title">
            <header className="ck-settings-header">
              <div><span className="ck-eyebrow">PREFERENCES</span><h2 id="ck-settings-title">Settings</h2></div>
              <button className="ck-icon-button" onClick={() => setSettingsOpen(false)} aria-label="Close settings"><X size={17} /></button>
            </header>
            <div className="ck-settings-row">
              <span><b>Appearance</b><small>Choose the look of your workspace.</small></span>
              <div className="ck-settings-segment">
                <button className={!darkMode ? 'active' : ''} onClick={() => setDarkMode(false)}>Light</button>
                <button className={darkMode ? 'active' : ''} onClick={() => setDarkMode(true)}>Dark</button>
              </div>
            </div>
            <div className="ck-settings-row">
              <span><b>Project storage</b><small>Projects are saved locally in this browser on this device.</small></span>
              <span className="ck-settings-value">On device</span>
            </div>
            <div className="ck-settings-row">
              <span><b>Export format</b><small>Video export uses WebM when supported by your browser.</small></span>
              <span className="ck-settings-value">WebM</span>
            </div>
            <p className="ck-settings-footnote">CAP PRO · Personal video editor</p>
          </section>
        </div>
      )}
      <input ref={inputRef} type="file" accept="video/*,image/*" multiple hidden onChange={(event) => { addFiles(event.target.files); event.currentTarget.value = ''; }} />
      <input ref={audioInputRef} type="file" accept="audio/*" hidden onChange={(event) => { addAudioFile(event.target.files?.[0] || null); event.currentTarget.value = ''; }} />
      <audio ref={audioPreviewRef} hidden preload="auto" />
      <canvas ref={canvasRef} hidden />
      {notice && <div className="ck-toast" role="status"><span>{notice}</span><button onClick={() => setNotice('')} aria-label="Dismiss"><X size={15} /></button></div>}
    </div>
  );
}

export default App;
