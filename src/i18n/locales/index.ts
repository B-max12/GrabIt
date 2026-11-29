import type { LocaleCode } from "../types";
import { en, type TranslationKey, type Translations } from "./en";
import { ur } from "./ur";
import { ar } from "./ar";
import { es } from "./es";

// Partial/full locale dictionaries
const LOCALES_MAP: Record<string, Partial<Translations>> = {
  en,
  ur,
  ar,
  es,
};

// French
LOCALES_MAP.fr = {
  "nav.downloads": "Téléchargements",
  "nav.history": "Historique",
  "nav.queues": "Files d'attente",
  "nav.statistics": "Statistiques",
  "nav.settings": "Paramètres",
  "action.download": "Télécharger",
  "action.pause": "Pause",
  "action.resume": "Reprendre",
  "action.cancel": "Annuler",
  "action.delete": "Supprimer",
  "downloads.title": "Téléchargements",
  "downloads.pauseAll": "Tout mettre en pause",
  "downloads.resumeAll": "Tout reprendre",
  "category.all": "Tous",
  "category.videos": "Vidéos",
  "category.audio": "Audio",
  "category.documents": "Documents",
  "status.downloading": "Téléchargement",
  "status.completed": "Terminé",
};

// German
LOCALES_MAP.de = {
  "nav.downloads": "Downloads",
  "nav.history": "Verlauf",
  "nav.queues": "Warteschlangen",
  "nav.statistics": "Statistiken",
  "nav.settings": "Einstellungen",
  "action.download": "Herunterladen",
  "action.pause": "Pausieren",
  "action.resume": "Fortsetzen",
  "action.cancel": "Abbrechen",
  "action.delete": "Löschen",
  "downloads.title": "Downloads",
  "downloads.pauseAll": "Alle anhalten",
  "downloads.resumeAll": "Alle fortsetzen",
  "category.all": "Alle",
  "category.videos": "Videos",
  "category.audio": "Audio",
  "category.documents": "Dokumente",
  "status.downloading": "Wird heruntergeladen",
  "status.completed": "Abgeschlossen",
};

// Chinese (Simplified)
LOCALES_MAP.zh = {
  "nav.downloads": "下载",
  "nav.history": "历史记录",
  "nav.queues": "队列",
  "nav.statistics": "统计信息",
  "nav.settings": "设置",
  "action.download": "下载",
  "action.pause": "暂停",
  "action.resume": "恢复",
  "action.cancel": "取消",
  "action.delete": "删除",
  "downloads.title": "下载列表",
  "downloads.pauseAll": "全部暂停",
  "downloads.resumeAll": "全部恢复",
  "category.all": "全部",
  "category.videos": "视频",
  "category.audio": "音频",
  "category.documents": "文档",
  "status.downloading": "下载中",
  "status.completed": "已完成",
};

// Japanese
LOCALES_MAP.ja = {
  "nav.downloads": "ダウンロード",
  "nav.history": "履歴",
  "nav.queues": "キュー",
  "nav.statistics": "統計",
  "nav.settings": "設定",
  "action.download": "ダウンロード",
  "action.pause": "一時停止",
  "action.resume": "再開",
  "action.cancel": "キャンセル",
  "action.delete": "削除",
  "downloads.title": "ダウンロード",
  "downloads.pauseAll": "すべて一時停止",
  "downloads.resumeAll": "すべて再開",
  "category.all": "すべて",
  "category.videos": "動画",
  "category.audio": "音声",
  "category.documents": "ドキュメント",
  "status.downloading": "ダウンロード中",
  "status.completed": "完了",
};

// Russian
LOCALES_MAP.ru = {
  "nav.downloads": "Загрузки",
  "nav.history": "История",
  "nav.queues": "Очереди",
  "nav.statistics": "Статистика",
  "nav.settings": "Настройки",
  "action.download": "Скачать",
  "action.pause": "Пауза",
  "action.resume": "Возобновить",
  "action.cancel": "Отмена",
  "action.delete": "Удалить",
  "downloads.title": "Загрузки",
  "downloads.pauseAll": "Приостановить все",
  "downloads.resumeAll": "Возобновить все",
  "category.all": "Все",
  "category.videos": "Видео",
  "category.audio": "Аудио",
  "category.documents": "Документы",
  "status.downloading": "Загрузка",
  "status.completed": "Завершено",
};

// Portuguese
LOCALES_MAP.pt = {
  "nav.downloads": "Transferências",
  "nav.history": "Histórico",
  "nav.queues": "Filas",
  "nav.statistics": "Estatísticas",
  "nav.settings": "Definições",
  "action.download": "Descarregar",
  "action.pause": "Pausar",
  "action.resume": "Retomar",
  "action.cancel": "Cancelar",
  "action.delete": "Eliminar",
  "downloads.title": "Transferências",
  "downloads.pauseAll": "Pausar tudo",
  "downloads.resumeAll": "Retomar tudo",
  "category.all": "Todos",
  "category.videos": "Vídeos",
  "category.audio": "Áudio",
  "category.documents": "Documentos",
  "status.downloading": "A transferir",
  "status.completed": "Concluído",
};

// Turkish
LOCALES_MAP.tr = {
  "nav.downloads": "İndirmeler",
  "nav.history": "Geçmiş",
  "nav.queues": "Kuyruklar",
  "nav.statistics": "İstatistikler",
  "nav.settings": "Ayarlar",
  "action.download": "İndir",
  "action.pause": "Duraklat",
  "action.resume": "Devam Et",
  "action.cancel": "İptal",
  "action.delete": "Sil",
  "downloads.title": "İndirmeler",
  "downloads.pauseAll": "Tümünü Duraklat",
  "downloads.resumeAll": "Tümünü Devam Ettir",
  "category.all": "Tümü",
  "category.videos": "Videolar",
  "category.audio": "Ses",
  "category.documents": "Belgeler",
  "status.downloading": "İndiriliyor",
  "status.completed": "Tamamlandı",
};

// Hindi
LOCALES_MAP.hi = {
  "nav.downloads": "डाउनलोड",
  "nav.history": "इतिहास",
  "nav.queues": "कतारें",
  "nav.statistics": "सांख्यिकी",
  "nav.settings": "सेटिंग्स",
  "action.download": "डाउनलोड करें",
  "action.pause": "रोकें",
  "action.resume": "फिर शुरू करें",
  "action.cancel": "रद्द करें",
  "action.delete": "हटाएं",
  "downloads.title": "डाउनलोड",
  "downloads.pauseAll": "सभी रोकें",
  "downloads.resumeAll": "सभी शुरू करें",
  "category.all": "सभी",
  "category.videos": "वीडियो",
  "category.audio": "ऑडियो",
  "category.documents": "दस्तावेज़",
  "status.downloading": "डाउनलोड हो रहा है",
  "status.completed": "पूर्ण",
};

export function getTranslation(locale: LocaleCode, key: TranslationKey): string {
  const dict = LOCALES_MAP[locale];
  if (dict && dict[key]) {
    return dict[key]!;
  }
  // Fallback to English
  return en[key] || (key as string);
}
