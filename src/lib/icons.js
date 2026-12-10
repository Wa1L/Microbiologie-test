/* Jeu d'icônes unique (Lucide) — utilisé côté Astro (set:html) et dans les scripts.
 * Seules les icônes importées ici sont incluses dans le bundle. */
import {
  Search, Sun, Moon, Flame, LayoutDashboard, BookOpen, Library, FileText, Newspaper, CreditCard,
  House, ChartColumn, User, ShieldCheck, Check, CircleCheck, Circle, Star, Lock, Gift, X, Undo2,
  ChevronDown, ArrowRight, Play, NotebookPen, CircleHelp, Pill, Stethoscope, FlaskConical, Microscope,
  Virus, Germ, ShieldAlert, Shuffle, Tag, Receipt, Mail, Smartphone, Laptop, PartyPopper, Target,
  Trophy, Medal, Crown, Zap, Sprout, Award, TrendingDown, MoonStar, CircleX, CircleDashed, Bookmark,
  ClipboardList, Activity, TestTube, Droplets, Sparkles, LogIn, Info,
  Eye, EyeOff, CalendarClock, Hourglass, RefreshCw, List, LayoutGrid, ChevronLeft, ChevronRight, GraduationCap, Clock, Lightbulb, CalendarDays, ChevronUp, Printer, ListOrdered, BookCheck, Repeat, Flag, Highlighter,
} from 'lucide-static';

const SET = {
  search: Search, sun: Sun, moon: Moon, flame: Flame, dashboard: LayoutDashboard, cases: BookOpen,
  fiches: Library, file: FileText, blog: Newspaper, card: CreditCard, home: House, chart: ChartColumn,
  user: User, admin: ShieldCheck, check: Check, 'check-circle': CircleCheck, circle: Circle, star: Star,
  lock: Lock, gift: Gift, x: X, undo: Undo2, chevron: ChevronDown, arrow: ArrowRight, play: Play,
  note: NotebookPen, help: CircleHelp, pill: Pill, stethoscope: Stethoscope, flask: FlaskConical,
  microscope: Microscope, virus: Virus, germ: Germ, 'shield-alert': ShieldAlert, shuffle: Shuffle,
  tag: Tag, receipt: Receipt, mail: Mail, phone: Smartphone, laptop: Laptop, party: PartyPopper,
  target: Target, trophy: Trophy, medal: Medal, crown: Crown, zap: Zap, sprout: Sprout, award: Award,
  'trending-down': TrendingDown, sleep: MoonStar, 'x-circle': CircleX, partial: CircleDashed,
  bookmark: Bookmark, list: ClipboardList, activity: Activity, tube: TestTube, drops: Droplets,
  sparkles: Sparkles, login: LogIn, info: Info,
  eye: Eye, 'eye-off': EyeOff, 'calendar-clock': CalendarClock, hourglass: Hourglass, refresh: RefreshCw, 'list-view': List, grid: LayoutGrid,
  prev: ChevronLeft, next: ChevronRight, grad: GraduationCap, clock: Clock, bulb: Lightbulb, calendar: CalendarDays, 'chevron-up': ChevronUp,
  printer: Printer, toc: ListOrdered, 'book-check': BookCheck, repeat: Repeat, flag: Flag, highlighter: Highlighter,
};

const cache = {};
/** SVG en ligne, taille 1em (réglable en CSS via .ic), décoratif par défaut. */
export function icon(name, cls = '') {
  const key = name + '|' + cls;
  if (cache[key]) return cache[key];
  const raw = SET[name];
  if (!raw) return '';
  const svg = raw
    .replace(/\s*\n\s*/g, ' ')
    .replace(/<!--.*?-->/g, '')
    .replace(/class="[^"]*"/, `class="ic${cls ? ' ' + cls : ''}" aria-hidden="true" focusable="false"`)
    .replace(/ width="24" height="24"/, '')
    .replace(/>\s+</g, '><').replace(/\s+>/g, '>')
    .trim();
  return (cache[key] = svg);
}

/* Familles : une icône et une couleur chacune (couleurs définies dans ds.css : .fam-*) */
export const FAMILIES = {
  bacteria: { icon: 'germ', label: 'Bactéries' },
  virus: { icon: 'virus', label: 'Virus' },
  resistance: { icon: 'shield-alert', label: 'Résistance' },
  antibiotics: { icon: 'pill', label: 'Antibiotiques' },
  techniques: { icon: 'microscope', label: 'Techniques' },
  syndromes: { icon: 'stethoscope', label: 'Syndromes' },
  myco: { icon: 'sprout', label: 'Mycologie & parasitologie' },
  mix: { icon: 'shuffle', label: 'Mix' },
};

export const PART_FAMILY = {
  '01-resistance-aux-antibiotiques': 'resistance',
  '02-virologie': 'virus',
  '03-bacteriologie': 'bacteria',
  '04-mix': 'mix',
};

/** Pastille d'icône de famille (carré arrondi coloré). */
export function famBadge(fam, size = '') {
  const f = FAMILIES[fam] || FAMILIES.mix;
  return `<span class="fam-badge fam-${fam}${size ? ' ' + size : ''}" title="${f.label}">${icon(f.icon)}</span>`;
}
export const partBadge = (slug, size) => famBadge(PART_FAMILY[slug] || 'mix', size);

/* Famille d'une fiche : d'abord sa nature (systématique virale / bactérienne), sinon son groupe. */
const GROUP_FAMILY = {
  'Antibiotiques': 'antibiotics', 'Vaccination et sérothérapie': 'antibiotics', 'Chimiothérapie antivirale': 'antibiotics',
  'Techniques de diagnostic en virologie': 'techniques',
  'Mycologie': 'myco', 'Parasitologie': 'myco',
  'Virologie': 'virus', 'Infections respiratoires virales': 'virus', 'Infections virales du SNC': 'virus',
  'Infections cutanées virales': 'virus', 'Zoonoses virales': 'virus', 'Infections virales néonatales': 'virus',
  'Bactériologie': 'bacteria', 'Bactériologie fondamentale': 'bacteria', 'Infections gastro-intestinales bactériennes': 'bacteria',
  'Infections à Staphylococcus': 'bacteria', 'Infections cutanées bactériennes': 'bacteria', 'Infections urinaires': 'bacteria',
  'Infections bactériennes du SNC': 'bacteria', 'Zoonoses bactériennes': 'bacteria', 'Infections respiratoires bactériennes': 'bacteria',
  'Infections bactériennes materno-fœtales': 'bacteria', 'IST et infections génitales': 'bacteria',
};
export function ficheFamily(group, subtitle = '', title = '') {
  if (/virale/i.test(subtitle)) return 'virus';
  if (/bact/i.test(subtitle)) return 'bacteria';
  if (/r[ée]sistance/i.test(title)) return 'resistance';
  return GROUP_FAMILY[group] || 'syndromes';
}
