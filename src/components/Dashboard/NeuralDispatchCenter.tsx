"use client";

import { getAuthHeader, withToken } from '@/lib/authToken';
import { isMobileDevice, saveMediaToDevice } from '@/lib/saveMedia';
import React, { useState, useEffect, useRef } from 'react';
import {
  Video,
  Edit3,
  UserSquare2,
  Palette,
  CheckCircle2,
  ChevronRight,
  Sparkles,
  Smartphone,
  Instagram,
  Youtube,
  ShoppingBag,
  Store,
  Mail,
  Globe,
  Zap,
  AlertCircle,
  ThumbsUp,
  Download,
  X,
  Lock,
  Rocket
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { motion, AnimatePresence } from 'framer-motion';
import { useEmpire } from '@/lib/EmpireContext';
import { API_URL, PWA_URL, OWNER_EMAIL } from '@/lib/config';
import { mergeDispatchCards, isUsableMediaUrl, cardQueueType } from '@/lib/dispatchMerge';
import { getEmpireUserId } from '@/lib/api-service';

const platformIcons: Record<string, any> = {
  TikTok: Smartphone,
  Instagram: Instagram,
  YouTube: Youtube,
  Etsy: ShoppingBag,
  Shopify: Store,
  Gmail: Mail,
  'Empire Email': Mail,
  GoDaddy: Globe,
  'Systeme.io': Zap
};

export function NeuralDispatchCenter() {
  const { connectedPlatforms, isAdmin, userEmail } = useEmpire();
  // OWNER-ONLY scoping (owner Sep 30): the "Get Started" CTA is ONLY for the
  // owner's account — never for client accounts. Resolve from auth, never
  // assume/derive: isAdmin is granted by EmpireContext only when the
  // authenticated empire_userId is the seeded owner zero-UUID, and userEmail
  // comes from the backend /api/settings/hydrate response. Same established
  // pattern as EmpireTabs.tsx.
  const isOwner = isAdmin || userEmail?.toLowerCase() === OWNER_EMAIL;
  // HIDDEN per owner Oct 12 (render #5 ADJUST task): the "Neural Feedback
  // (One line changes)" box and the owner-only "Get Started" button are hidden
  // during the launch-gate review. CODE KEPT INTACT — flip a flag to restore.
  const SHOW_NEURAL_FEEDBACK_BOX = false; // restore = set true
  const SHOW_GET_STARTED_BUTTON = false; // restore = set true
  // DEFAULT QUEUE IS FACELESS (owner decision, Nov 12): Operations Base opens on
  // the one video mode the product actually renders today. Nothing else about
  // the queue state changes — picking a box still drives the same review view.
  const [activeQueue, setActiveQueue] = useState<string | null>('faceless');
  const [selectedApps, setSelectedApps] = useState<string[]>([]);
  const [isApproved, setIsApproved] = useState(false);
  const [view, setView] = useState<'grid' | 'review'>('grid');
  const [draftNumber, setDraftNumber] = useState(1);
  const [feedback, setFeedback] = useState('');
  const [pendingCounts, setPendingCounts] = useState<Record<string, number>>({});
  const [approvalItems, setApprovalItems] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [currentApproval, setCurrentApproval] = useState<any | null>(null);
  const [feedbackStatus, setFeedbackStatus] = useState<{
    tone: 'info' | 'success' | 'error';
    text: string;
  } | null>(null);
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);
  const [feedbackPlaceholder, setFeedbackPlaceholder] = useState("e.g. 'Fix the audio' or 'Change the last sentence to mention free shipping'...");
  const feedbackInputRef = useRef<HTMLInputElement>(null);

  const queueTypeMap: Record<string, string> = {
    videos: 'video',
    edits: 'edit',
    faceless: 'faceless',
    designs: 'design'
  };

  // Fetch real pending approvals + completed video assets from backend
  const fetchApprovals = async () => {
    try {
      // Resolve the user id the same way the rest of the Studio fetches do
      // (getEmpireUserId: camelCase → legacy snake_case → cookie → generate +
      // persist). NEVER silently abort into an empty grid when the id is
      // missing — surface a visible error state instead so the owner sees why
      // Operations is empty rather than assuming nothing was ever created.
      const userId = getEmpireUserId();
      if (!userId) {
        setFetchError("Couldn't resolve your session — Operations couldn't load. Refresh to retry.");
        setIsLoading(false);
        return;
      }
      setFetchError(null);

      // ── Source 1: pending approvals ──────────────────────────────────────────
      // Approval cards carry the REAL media row id in payload.assetId (their own
      // id is the approvals-table uuid). The canonical merge below reconciles the
      // two id namespaces so the same video never renders as both an approval
      // card and an asset/project card.
      let approvals: any[] = [];
      try {
        const approvalsRes = await fetch(`${API_URL}/api/approval/pending`, {
          headers: { 'Authorization': getAuthHeader(), 'x-user-id': userId }
        });
        if (approvalsRes.ok) {
          const data = await approvalsRes.json();
          approvals = data.approvals || [];
        }
      } catch {}

      // ── Source 2: library assets (creations + scene projects /assets embeds) ──
      // Cards carry the RAW creation type (video/enhanced_video/neural_twin/
      // faceless/design/edit) — cardQueueType maps it to the right box and
      // must see the raw value, NOT a pre-flattened 'video', or Neural Twin
      // assets would sink into the general Videos box (owner Sep 21 defect).
      let assetItems: any[] = [];
      // Whether the live-universe fetches below actually returned HTTP ok
      // (independent of how many items they yielded). See merged call below:
      // an empty-but-confirmed universe must still drop stale approval ghosts;
      // only a network error may fail open.
      let liveAssetsOk = false;
      try {
        const assetsRes = await fetch(`${API_URL}/api/studio/assets`, {
          headers: { 'Authorization': getAuthHeader(), 'x-user-id': userId }
        });
        if (assetsRes.ok) {
          liveAssetsOk = true;
          const assetsData = await assetsRes.json();
          const completedAssets = (assetsData.assets || []).filter(
            (a: any) =>
              a.status !== 'processing' &&
              a.status !== 'failed' &&
              // Only surface assets with a playable/usable media URL. A creation
              // that failed R2 upload (or has no media) would otherwise become a
              // url-less card that can never be viewed — drop it from the queue.
              (a.fileUrl || a.thumbnailUrl || a.masterVideoUrl)
          );
          assetItems = completedAssets.map((asset: any) => ({
            id: asset.id,
            type: asset.type || 'video',
            status: asset.status || 'completed',
            payload: {
              title: asset.title || 'Generated Asset',
              videoUrl: asset.fileUrl,
              assetId: asset.id,
              status: asset.status || 'completed'
            }
          }));
        }
      } catch {}

      // ── Source 3: completed video projects ───────────────────────────────────
      // /api/studio/video-projects is the source of truth for projects completed
      // while the browser was closed (restart-safe scene pipeline) — it regenerates
      // signed R2 URLs on read, so its row wins over the assets copy of the same
      // project id during the canonical merge below.
      let projectItems: any[] = [];
      let liveProjectsOk = false;
      try {
        const projectsRes = await fetch(`${API_URL}/api/studio/video-projects`, {
          headers: { 'Authorization': getAuthHeader(), 'x-user-id': userId }
        });
        if (projectsRes.ok) {
          liveProjectsOk = true;
          const projectsData = await projectsRes.json();
          const completedProjects = (projectsData.projects || []).filter((p: any) => p.status === 'completed' && p.finalVideoUrl);
          projectItems = completedProjects.map((proj: any) => ({
            id: proj.id,
            type: 'video',
            status: 'completed',
            payload: {
              title: proj.title || 'Scene-Based Video Project',
              videoUrl: proj.finalVideoUrl,
              assetId: proj.id,
              status: 'completed',
              // Surface the project's REAL engine mode (metadata.mode is
              // 'scene' | 'faceless' — written by the scene/faceless pipeline).
              // cardQueueType routes payload.mode === 'faceless' to the
              // Faceless box; scene/customize stays in the Videos box. Without
              // this, every completed project card was classified by its
              // hardcoded top-level type 'video' and faceless drafts sank into
              // the general Videos box (owner's live Sep 28 test).
              mode: proj.metadata?.mode || 'scene'
            }
          }));
        }
      } catch {}

      // ── Source 4: localStorage fast path ─────────────────────────────────────
      // mergeDispatchCards adds these LAST, keyed by id, so a stale signed URL
      // only supplies an entry when the backend has no row for its id (e.g. stuck
      // entries that never hit the DB) and never shadows a fresh backend URL.
      let localItems: any[] = [];
      try {
        const completedProjects = JSON.parse(localStorage.getItem('empire_completed_projects') || '[]');
        const videoProjects = completedProjects.filter((p: any) => p.url);
        localItems = videoProjects.map((proj: any) => ({
          id: proj.id,
          type: 'video',
          status: 'completed',
          payload: {
            title: 'Scene-Based Video Project',
            videoUrl: proj.url,
            assetId: proj.id,
            status: 'completed'
          }
        }));
      } catch {}

      // ── Canonical merge: ONE card per unique media row ──────────────────────
      // Dedupes across all four sources by the media id an approval's
      // payload.assetId points at (e.g. approval 8bae3515 → creation 2617d88e
      // becomes ONE card, not two), keeps the richest card fields (fresh final
      // URL, status, saved state), and drops completed-video GHOST approvals
      // whose underlying creation/project row no longer exists (the stale scene
      // receipts behind the owner's "2 popped up each time I made a video").
      // Failed cards and every other approval type pass through unchanged.
      // liveConfirmed = at least one live-universe fetch returned HTTP ok (even
      // with zero items) — so a fully-empty Operations universe that the server
      // confirmed still ghost-drops stale approvals instead of resurrecting them.
      const liveConfirmed = liveAssetsOk || liveProjectsOk;
      const approvalItems = mergeDispatchCards(approvals, assetItems, projectItems, localItems, liveConfirmed);

      setApprovalItems(approvalItems);
      // Group counts by QUEUE — via cardQueueType, which resolves the richest
      // classification signal (payload.category/mode/type) instead of the
      // merged top-level type alone. Without this, a Faceless approval merged
      // onto its scene-project media row would carry type 'video' and count
      // under the general Videos box (owner's live Sep 21 test).
      const counts: Record<string, number> = {};
      approvalItems.forEach((item: any) => {
        const type = cardQueueType(item);
        counts[type] = (counts[type] || 0) + 1;
      });
      setPendingCounts(counts);
    } catch (err) {
      console.warn('Failed to fetch approvals:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchApprovals();
  }, []);

  // Auto-refresh: a completed render (restart-safe scene pipeline) should
  // surface in Operations without a manual page reload. Re-fetch on tab focus
  // and on a light 45s interval. NEVER refresh while the review modal is open —
  // the merge is idempotent so new data just appears, but a mid-review refresh
  // would re-select/replace the card being reviewed.
  useEffect(() => {
    const refresh = () => {
      if (view !== 'review') fetchApprovals();
    };
    window.addEventListener('focus', refresh);
    const interval = window.setInterval(refresh, 45_000);
    return () => {
      window.removeEventListener('focus', refresh);
      window.clearInterval(interval);
    };
  }, [view]);

  // When entering review, find matching approval for this queue
  useEffect(() => {
    if (view === 'review' && activeQueue) {
      const approvalType = queueTypeMap[activeQueue];
      // For video queue, match any video-type approval. A card without a
      // videoUrl still opens in review — the player area shows the placeholder
      // and the delete (X) stays reachable, so a url-less/stuck card can be
      // removed instead of blocking the queue forever.
      const match = approvalItems.find((item: any) => {
        // Match by QUEUE (cardQueueType), not the merged top-level type —
        // a Faceless card can carry type 'video' after merging onto its
        // project/media row, and it must still surface in the Faceless box.
        return cardQueueType(item) === approvalType;
      });
      setCurrentApproval(match || null);
      setDraftNumber(1);
    }
  }, [view, activeQueue, approvalItems]);

  const hasLinks = connectedPlatforms.length > 0;

  // ONLY THE VIDEOS QUEUE IS PARKED (owner decision, Nov 12; Edits restored by
  // the owner Nov 12): Operations Base shows Videos off, Edits on, plus Faceless
  // and Designs. Nothing was deleted: the Videos box, its icon, count and the
  // whole review/dispatch path below are still in this file, made unreachable by
  // this ONE flag. TO RESTORE VIDEOS: set PARKED_VIDEOS to `false`.
  const PARKED_VIDEOS: boolean = true;
  // Edits is LIVE again — the matching PARKED_EDITS flag in the Studio page
  // shows the AI Video Editor box, so an edit always has a queue to land in.
  // TO PARK EDITS AGAIN: set this to `true` AND PARKED_EDITS to `true` there.
  const PARKED_EDITS: boolean = false;
  const PARKED_QUEUE_IDS = [
    ...(PARKED_VIDEOS ? ['videos'] : []),
    ...(PARKED_EDITS ? ['edits'] : []),
  ];

  const allCategories = [
    { id: 'videos', label: 'Videos', icon: Video, count: pendingCounts['video'] || pendingCounts['videos'] || (hasLinks && !isLoading ? 0 : 0) },
    { id: 'edits', label: 'Edits', icon: Edit3, count: pendingCounts['edit'] || pendingCounts['edits'] || (hasLinks && !isLoading ? 0 : 0) },
    { id: 'faceless', label: 'Faceless', icon: UserSquare2, count: pendingCounts['faceless'] || pendingCounts['twin'] || (hasLinks && !isLoading ? 0 : 0) },
    { id: 'designs', label: 'Designs', icon: Palette, count: pendingCounts['design'] || pendingCounts['designs'] || (hasLinks && !isLoading ? 0 : 0) },
  ];

  const categories = PARKED_QUEUE_IDS.length
    ? allCategories.filter((cat) => !PARKED_QUEUE_IDS.includes(cat.id))
    : allCategories;

  const handleAppToggle = (platform: string) => {
    if (!isApproved) return;
    setSelectedApps(prev => 
      prev.includes(platform) 
        ? prev.filter(p => p !== platform) 
        : [...prev, platform]
    );
  };

  const handleDelete = async () => {
    // Lightweight confirmation guard before destructive delete.
    const title = currentApproval?.payload?.title || 'this item';
    if (!window.confirm(`Delete "${title}"? This permanently removes it (and its file) — you can't undo this.`)) return;
    // Use the creation ID (payload.assetId) for proper DB+R2 deletion
    const creationId = currentApproval?.payload?.assetId || currentApproval?.id;
    if (!creationId) return;
    let backendDeleted = false;
    try {
      const res = await fetch(`${API_URL}/api/studio/creation/${creationId}`, {
        method: 'DELETE',
        headers: { 'Authorization': getAuthHeader() },
      });
      if (res.ok) backendDeleted = true;
      else if (res.status !== 404) console.error('Delete failed:', await res.text());
      // 404 means there is no backend row — that is fine, the entry may be
      // a localStorage fast-path item with no DB row behind it.
    } catch (e) {
      console.error('Failed to delete creation:', e);
    }
    // Always remove the matching entry from the localStorage fast path too,
    // so stuck items (no backend row) truly disappear from the UI. This is the
    // fix for the "X does nothing" bug on local-only entries.
    try {
      const key = 'empire_completed_projects';
      const stored = JSON.parse(localStorage.getItem(key) || '[]');
      const remaining = stored.filter(
        (p: any) => (p.id || p.assetId) !== creationId
      );
      localStorage.setItem(key, JSON.stringify(remaining));
      if (stored.length !== remaining.length) backendDeleted = true;
    } catch {}
    setIsApproved(false);
    setView('grid');
    if (backendDeleted) fetchApprovals();
  };

  const handleSaveToLibrary = async () => {
    if (!currentApproval) return;
    try {
      const userId = getEmpireUserId();
      const res = await fetch(`${API_URL}/api/approval/save-to-library`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': getAuthHeader(),
          'x-user-id': userId || ''
        },
        body: JSON.stringify({
          approvalId: currentApproval.id
        })
      });
      if (res.ok) {
        setIsApproved(true);
        fetchApprovals();
      }
    } catch (err) {
      console.error('Failed to save to library:', err);
    }
  };

  // Post per-video Neural Feedback to the auto-fix endpoint. Audio/choppy
  // intents trigger a deterministic re-mix (new draft lands in Operations);
  // line-change intents edit one line (same voice, audio swap only);
  // other intents are recorded as a note. Status is surfaced honestly.
  const handleSubmitFeedback = async () => {
    const text = feedback.trim();
    const approvalId = currentApproval?.id;
    if (!text || !approvalId || isSubmittingFeedback) return;
    setIsSubmittingFeedback(true);
    setFeedbackStatus(null);
    try {
      const userId = getEmpireUserId();
      const res = await fetch(`${API_URL}/api/approval/${approvalId}/feedback`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': getAuthHeader(),
          'x-user-id': userId || ''
        },
        body: JSON.stringify({ feedback: text })
      });
      const data = await res.json().catch(() => ({}));
      const status = data?.status;

      if (res.ok) {
        if (status === 'line_changed') {
          // A NEW draft was created (reMixType 'line_change', tagged "line edited").
          // Surface the exact scene/line change from the response, then refresh
          // Operations so the new draft is visible/selectable.
          const lc = data?.lineChange;
          const detail = lc?.sceneNumber != null
            ? `Scene ${lc.sceneNumber}: ${lc.oldText ? `'${lc.oldText}'` : 'this line'} → ${lc.newText ? `'${lc.newText}'` : 'edited'}`
            : (lc?.newText ? `'${lc.newText}'` : '');
          setFeedbackStatus({
            tone: 'success',
            text: detail ? `Line edited — new draft created (${detail})` : 'Line edited — new draft created'
          });
          fetchApprovals();
        } else if (status === 'line_not_found') {
          // Backend could NOT match the requested line to a scene — zero spend.
          // Show the backend reason verbatim, keep the user's text so they can
          // rephrase, and focus the input with a "which line?" placeholder.
          const reason = data?.reason || "Couldn't match that line to a scene — which line? (scene number or exact words)";
          setFeedbackStatus({ tone: 'error', text: reason });
          setFeedbackPlaceholder("Which line? (scene number or exact words)");
          setTimeout(() => feedbackInputRef.current?.focus(), 0);
        } else if (status === 'repetitive_fixed' || status === 'combined_fixed') {
          // A NEW draft was created (reMixType 'repetitive', title "(repeats cut)").
          // Surface the dropped-scene detail from the response, then refresh
          // Operations so the new draft is visible/selectable. combined_fixed
          // means the SAME render satisfied voiceover AND dedup — report both.
          const rep = data?.repetitive;
          const dropped: Array<{ sceneNumber: number; matchSceneNumber: number; reason?: string }> = rep?.dropped || [];
          const detail = dropped.length > 0
            ? dropped.map((d) => `scene ${d.sceneNumber} (matched scene ${d.matchSceneNumber})`).join(', ')
            : (rep?.kept != null ? `${rep.kept} scenes kept` : '');
          const base = status === 'combined_fixed' ? 'Voiceover fixed & repeats cut' : 'Repeats cut';
          setFeedbackStatus({
            tone: 'success',
            text: detail ? `${base} — new draft created (dropped ${detail})` : `${base} — new draft created`
          });
          fetchApprovals();
        } else if (status === 'repetitive_not_found') {
          // Backend found no confident duplicates — zero spend. Show the reason
          // verbatim, keep the user's text so they can rephrase, and focus the
          // input with a "which scenes?" placeholder. Never imply a draft was made.
          const reason = data?.reason || 'No obvious repeats — which scenes feel repetitive?';
          setFeedbackStatus({ tone: 'error', text: reason });
          setFeedbackPlaceholder('Which scenes feel repetitive? (scene numbers)');
          setTimeout(() => feedbackInputRef.current?.focus(), 0);
        } else if (status === 'auto_fixed') {
          setFeedbackStatus({ tone: 'success', text: "Fixed version generated — see new draft" });
          // Refresh Operations so the new re-mix draft (saved:false, reMixOf)
          // appears in the queue like any other draft.
          fetchApprovals();
        } else if (status === 'components_expired') {
          setFeedbackStatus({ tone: 'error', text: "Can't auto-fix — this video's components have expired" });
        } else {
          setFeedbackStatus({ tone: 'success', text: 'Feedback noted' });
        }
        if (status !== 'line_not_found' && status !== 'repetitive_not_found') {
          setFeedback('');
          setFeedbackPlaceholder("e.g. 'Fix the audio' or 'Change the last sentence to mention free shipping'...");
        }
      } else {
        setFeedbackStatus({ tone: 'error', text: "Couldn't send feedback — please try again" });
      }
    } catch (err) {
      console.error('Failed to submit feedback:', err);
      setFeedbackStatus({ tone: 'error', text: "Couldn't send feedback — please try again" });
    } finally {
      setIsSubmittingFeedback(false);
    }
  };

  if (view === 'review') {
    // A card is only actionable (Save/Download) when it actually carries
    // PLAYABLE media. "Usable" means a real http(s) URL — legacy local paths
    // (e.g. "/app/public/assets/cinema/sora/...mp4" — creation 2c94144a) look
    // truthy but the file is gone, so counting them as media enabled actions on
    // a dead card whose download would error. Bare/relative paths count as NO
    // media: Save/Download disable, the failed-card treatment shows (same shape
    // PR #72 used: top-level status OR payload.status, plus a present-but-dead
    // URL), and Delete stays enabled so the dead card can be removed.
    const reviewMedia = isUsableMediaUrl(currentApproval?.payload?.videoUrl);
    const reviewFailed = !reviewMedia && (
      currentApproval?.status === 'failed' ||
      currentApproval?.payload?.status === 'failed' ||
      Boolean(currentApproval?.payload?.videoUrl)
    );
    return (
      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-slate-950 border !border-white/10 rounded-[40px] overflow-hidden shadow-2xl min-h-[600px] flex flex-col"
      >
        {/* REVIEW HEADER */}
        <div className="p-6 border-b border-white/5 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button onClick={() => setView('grid')} className="p-2 hover:bg-white/5 rounded-xl transition-colors">
              <ChevronRight className="w-5 h-5 text-slate-400 rotate-180" />
            </button>
            <div>
              <h3 className="text-sm font-black text-white uppercase tracking-widest">Reviewing: {activeQueue?.toUpperCase()}</h3>
              <p className="text-[10px] font-bold text-primary uppercase tracking-widest">Draft #{draftNumber}</p>
              {currentApproval?.payload?.ratioLabel ? (
                <p className="mt-1 text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  {currentApproval.payload.shape === 'horizontal' ? '▬ ' : currentApproval.payload.shape === 'square' ? '□ ' : currentApproval.payload.shape === 'portrait' ? '▮ ' : ''}
                  {currentApproval.payload.ratioLabel}
                </p>
              ) : null}
              {currentApproval?.payload?.reMixType === 'line_change' ? (
                <p className="mt-1 inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-amber-300">
                  <Sparkles className="w-3 h-3" />
                  line edited
                </p>
              ) : null}
              {currentApproval?.payload?.lineChange?.newText ? (
                <p className="mt-0.5 text-[10px] font-bold text-slate-500 truncate max-w-[320px]">
                  {currentApproval.payload.lineChange.sceneNumber != null ? `Scene ${currentApproval.payload.lineChange.sceneNumber}: ` : ''}
                  {currentApproval.payload.lineChange.oldText ? `'${currentApproval.payload.lineChange.oldText}' → ` : ''}
                  '{currentApproval.payload.lineChange.newText}'
                </p>
              ) : null}
              {currentApproval?.payload?.reMixType === 'repetitive' ? (
                <p className="mt-1 inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-amber-300">
                  <Sparkles className="w-3 h-3" />
                  repeats cut
                </p>
              ) : null}
              {currentApproval?.payload?.repetitive?.dropped?.length ? (
                <p className="mt-0.5 text-[10px] font-bold text-slate-500 truncate max-w-[320px]">
                  dropped {currentApproval.payload.repetitive.dropped.map((d: any) => `scene ${d.sceneNumber} (matched ${d.matchSceneNumber})`).join(', ')}
                </p>
              ) : null}
              {/* THE EDIT CARD TELLS THE TRUTH: the picks the file was made
                  with, and the before/after length — all read from the payload
                  `editCutService` wrote. A clip with no speech says so rather
                  than claiming captions that are not in the picture. */}
              {currentApproval?.payload?.captions ? (
                <div className="mt-2 space-y-0.5">
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-300">
                    {currentApproval.payload.captionsApplied
                      ? `Captions: ${currentApproval.payload.captions.fontLabel} \u00b7 ${currentApproval.payload.captions.colourLabel} \u00b7 ${currentApproval.payload.captions.sizeLabel}`
                      : 'No captions \u2014 no speech was found in this clip'}
                  </p>
                  {typeof currentApproval.payload.originalDurationSeconds === 'number' && typeof currentApproval.payload.deliveredDurationSeconds === 'number' ? (
                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                      {currentApproval.payload.originalDurationSeconds.toFixed(1)}s \u2192 {currentApproval.payload.deliveredDurationSeconds.toFixed(1)}s
                      {typeof currentApproval.payload.cutsApplied === 'number' ? ` \u00b7 ${currentApproval.payload.cutsApplied} cut${currentApproval.payload.cutsApplied === 1 ? '' : 's'}` : ''}
                    </p>
                  ) : null}
                  {!currentApproval.payload.captionsApplied && currentApproval.payload.captions.note ? (
                    <p className="text-[10px] font-medium text-slate-500">{currentApproval.payload.captions.note}</p>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-black uppercase tracking-widest">
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            AI Rendering Optimized
          </div>
        </div>

        {/* LARGE PLAYER AREA */}
        <div className="flex-1 bg-black/40 flex items-center justify-center relative group p-8">
          {reviewMedia ? (
              <div className="aspect-video w-full max-w-4xl bg-slate-900 rounded-[32px] border border-white/10 shadow-2xl overflow-hidden relative">
                <video
                  src={withToken(currentApproval.payload.videoUrl?.startsWith('http') ? currentApproval.payload.videoUrl : `${API_URL}${currentApproval.payload.videoUrl}`)}
                  controls
                  className="w-full h-full object-contain"
                  poster="/brands/video-placeholder.png"
                >
                  Your browser does not support the video element.
                </video>
                <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-black/80 to-transparent flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                  <span className="text-[10px] font-black text-amber-400 uppercase tracking-widest">Pending Review</span>
                </div>
              </div>
            ) : (
            <div className="aspect-video w-full max-w-4xl bg-slate-900 rounded-[32px] border border-white/10 shadow-2xl flex items-center justify-center relative overflow-hidden">
              <Video className="w-12 h-12 text-white/10" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent flex flex-col justify-end p-8">
                <p className="text-white font-black uppercase tracking-widest text-xs">Creation Preview</p>
                <p className="text-white/40 text-[10px] uppercase font-bold">Neural Engine v4.2</p>
              </div>
            </div>
          )}
        </div>

        {/* NEURAL EDIT BOX — the feedback INPUT alone is hidden while
            SHOW_NEURAL_FEEDBACK_BOX=false (owner Oct 12 render #5 ADJUST).
            The Save/Download/Delete action row below is NOT part of the
            feedback box — it must ALWAYS render (regression fixed: PR #93
            originally wrapped this whole section in the flag, which hid the
            action buttons with the feedback box). */}
        <div className="p-8 bg-slate-900/50 border-t border-white/5 space-y-6">
          {SHOW_NEURAL_FEEDBACK_BOX && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-primary" />
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Neural Feedback (One line changes)</label>
            </div>
            <div className="relative">
              <input 
                type="text" 
                ref={feedbackInputRef}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleSubmitFeedback(); } }}
                placeholder={feedbackPlaceholder}
                className="w-full bg-slate-950 border border-white/10 rounded-2xl p-5 pr-24 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-primary/50 transition-all"
              />
              <button
                onClick={handleSubmitFeedback}
                disabled={!feedback.trim() || isSubmittingFeedback}
                className="absolute right-2 top-1/2 -translate-y-1/2 px-4 py-2.5 bg-primary text-slate-950 rounded-xl font-black text-[10px] uppercase tracking-widest hover:scale-[1.02] active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isSubmittingFeedback ? 'Sending…' : 'Send'}
              </button>
            </div>
            {feedbackStatus && (
              <p className={cn(
                "text-[10px] font-bold uppercase tracking-widest",
                feedbackStatus.tone === 'success' && "text-emerald-400",
                feedbackStatus.tone === 'error' && "text-red-400",
                feedbackStatus.tone === 'info' && "text-slate-400"
              )}>
                {feedbackStatus.text}
              </p>
            )}
          </div>
          )}

          {reviewFailed && (
            <p className="text-[10px] font-bold uppercase tracking-widest text-red-400">
              Render failed — regenerate in Studio
            </p>
          )}

          {/* ACTION ROW — SAVE / DOWNLOAD / DELETE. Always rendered
              (regression fix: these were accidentally inside the
              SHOW_NEURAL_FEEDBACK_BOX gate since PR #93 and vanished with
              it). Get Started remains owner-flag-gated by design. */}
          <div className="flex gap-3">
            <button 
              onClick={handleSaveToLibrary}
              disabled={!reviewMedia}
              className="flex-1 py-5 bg-emerald-500 text-white rounded-2xl font-black text-xs uppercase tracking-[0.2em] hover:scale-[1.02] active:scale-95 transition-all shadow-xl shadow-emerald-500/20 flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100 disabled:active:scale-100"
            >
              <CheckCircle2 className="w-4 h-4" />
              Save
            </button>
            <button 
              onClick={() => {
                const id = currentApproval?.payload?.assetId || currentApproval?.id;
                if (!id || !reviewMedia) return;
                // Route ALL downloads through the user-scoped download proxy
                // (/api/studio/download/:id). The proxy streams the file buffer
                // directly from R2 server-side, bypassing stale 1hr-presigned
                // signed URLs and CORS — which previously caused "r2 fetch failed"
                // when the Download button window.open'd the raw R2 media URL.
                // On a phone, fetch it with the session header and hand the File
                // to the native share sheet ("Save Video" → camera roll); a new
                // tab on an iPhone is a web page, not the camera roll.
                if (isMobileDevice()) {
                  void saveMediaToDevice(id, {
                    title: currentApproval?.payload?.title,
                    sourceUrl: currentApproval?.payload?.videoUrl,
                  });
                  return;
                }
                // A download link cannot send a header, so the real session token
                // rides as ?token= (withToken only ever adds it to our own API URLs).
                window.open(withToken(`${API_URL}/api/studio/download/${id}`), '_blank');
              }}
              disabled={!reviewMedia}
              className="flex-1 py-5 bg-primary text-slate-950 rounded-2xl font-black text-xs uppercase tracking-[0.2em] hover:scale-[1.02] active:scale-95 transition-all shadow-xl shadow-primary/20 flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100 disabled:active:scale-100"
            >
              <Download className="w-4 h-4" />
              Download
            </button>
            {/* GET STARTED — owner Sep 30: completed Operations video card CTA that
                opens the PWA in a new tab. URL lives in ONE named constant
                (src/lib/config.ts PWA_URL) so a future custom-domain swap is a
                single-line change. Mirrors Save/Download: only actionable when
                the card carries playable media. OWNER-ONLY: rendered only for
                the owner's account (isAdmin via seeded zero-UUID auth check OR
                email from backend hydrate) — never shown to client accounts. */}
            {isOwner && SHOW_GET_STARTED_BUTTON && (
            <a
              href={PWA_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={!reviewMedia}
              onClick={(e) => { if (!reviewMedia) e.preventDefault(); }}
              className={cn(
                "flex-1 relative overflow-hidden py-5 bg-slate-900/80 border !border-primary/30 rounded-2xl font-black text-xs uppercase tracking-[0.2em] flex items-center justify-center gap-2 transition-all shadow-xl shadow-primary/10 hover:border-primary/60 hover:shadow-[0_0_30px_rgba(var(--primary-rgb),0.25)] active:scale-95",
                reviewMedia ? "text-primary" : "opacity-40 cursor-not-allowed pointer-events-none"
              )}
            >
              <div className="pointer-events-none absolute -top-10 -right-10 w-24 h-24 bg-primary/20 rounded-full blur-[60px]" />
              <Rocket className="w-4 h-4" />
              Get Started
            </a>
            )}
            <button 
              onClick={handleDelete}
              className="py-5 px-6 bg-red-500/10 text-red-400 border border-red-500/20 rounded-2xl font-black text-xs uppercase tracking-[0.2em] hover:bg-red-500/20 transition-all flex items-center justify-center gap-2"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </motion.div>
    );
  }

  return (
    <div className="bg-theme-surface/40 backdrop-blur-xl border !border-white/10 rounded-[40px] overflow-hidden shadow-2xl p-6 md:p-8 space-y-8 md:space-y-12">
      {/* 50/50 SPLIT: Queues on LEFT, Dispatch Targets on RIGHT */}
      <div className="grid grid-cols-2 gap-4 md:gap-12">
        
        {/* ── LEFT: CREATION QUEUES ─────────────────────── */}
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            <Sparkles className="w-5 h-5 text-primary" />
            <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.3em] truncate">Queues</h4>
          </div>

          {/* Visible error state when the account session truly can't be resolved
              — never a silent empty grid. */}
          {fetchError && (
            <div className="flex items-center justify-start gap-2 px-3 py-2 rounded-2xl bg-red-500/5 border !border-red-500/10">
              <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
              <span className="text-[8px] font-bold text-red-300 uppercase tracking-widest">{fetchError}</span>
            </div>
          )}

          <div className="space-y-3">
            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => {
                  setActiveQueue(cat.id);
                  setView('review');
                  setIsApproved(false);
                }}
                className={cn(
                  "w-full rounded-[24px] p-3 md:p-5 flex flex-col md:flex-row items-center gap-3 md:gap-5 transition-all border !border-white/5 relative group overflow-hidden",
                  activeQueue === cat.id
                    ? "bg-white/10 !border-white/40 shadow-[0_0_30px_rgba(255,255,255,0.1)]"
                    : "bg-slate-900/50 !border-white/5 hover:!border-white/20"
                )}
              >
                <div className={cn(
                  "w-10 h-10 md:w-11 md:h-11 rounded-2xl flex items-center justify-center transition-colors shrink-0",
                  activeQueue === cat.id ? "bg-white text-slate-950" : "bg-white/5 text-slate-400 group-hover:text-white"
                )}>
                  <cat.icon className="w-5 h-5" />
                </div>
                <div className="text-center md:text-left">
                  <p className="text-[10px] md:text-xs font-black uppercase tracking-widest text-white leading-tight">{cat.label}</p>
                  <p className="text-[8px] md:text-[9px] font-bold text-slate-500 uppercase mt-0.5">{cat.count} items</p>
                </div>
                <ChevronRight className="w-4 h-4 ml-auto text-slate-600 group-hover:text-primary transition-colors hidden md:block" />
                <div className="absolute inset-0 bg-gradient-to-br from-white/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
              </button>
            ))}
          </div>
        </div>

        {/* ── RIGHT: DISPATCH TARGETS ───────────────────── */}
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            <Smartphone className="w-5 h-5 text-primary" />
            <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.3em] truncate">
              {isApproved ? 'Targets ✓' : 'Targets'}
            </h4>
          </div>

          {/* LOCKED STATE — owner Sep 28: "seeing the Canva needs to be
              removed." Previously the connected-platform buttons (incl. Canva)
              rendered at opacity-25 grayscale UNDER the LOCKED badge, so the
              asset was still visible behind the lock. Now the locked state is a
              single frosted lock surface with NO platform assets — the asset
              list only renders once the approval unlocks it. */}
          {!isApproved ? (
            <div className="relative overflow-hidden rounded-[24px] border !border-white/10 bg-slate-900/60 backdrop-blur-xl min-h-[180px] flex flex-col items-center justify-center text-center gap-3 px-6 py-10">
              <div className="absolute -top-16 -right-16 w-48 h-48 bg-primary/10 rounded-full blur-[80px] pointer-events-none" />
              <div className="absolute -bottom-16 -left-16 w-48 h-48 bg-primary/10 rounded-full blur-[80px] pointer-events-none" />
              <div className="relative w-11 h-11 rounded-2xl bg-amber-500/10 border !border-amber-500/20 flex items-center justify-center">
                <Lock className="w-5 h-5 text-amber-400" />
              </div>
              <p className="relative text-[10px] font-black text-amber-300 uppercase tracking-[0.3em]">
                Ability Coming Soon
              </p>
            </div>
          ) : (
          <div className="space-y-3">
            {connectedPlatforms.length > 0 ? (
              connectedPlatforms.map((platform) => {
                const isSelected = selectedApps.includes(platform);
                return (
                  <button
                    key={platform}
                    onClick={() => handleAppToggle(platform)}
                    className={cn(
                      "w-full rounded-[24px] p-3 md:p-4 border !border-white/5 flex flex-col md:flex-row items-center gap-3 md:gap-4 transition-all group relative overflow-hidden",
                      isSelected
                        ? "bg-emerald-500/10 !border-emerald-500/40 shadow-[0_0_30px_rgba(16,185,129,0.1)]"
                        : "bg-slate-900/40 !border-white/5 hover:!border-white/10"
                    )}
                  >
                    <div className={cn(
                      "w-9 h-9 md:w-10 md:h-10 rounded-xl flex items-center justify-center text-xs font-black relative overflow-hidden shrink-0 transition-all",
                      isSelected ? "bg-emerald-500 text-slate-950 shadow-[0_0_20px_rgba(16,185,129,0.4)] scale-110" : "bg-white/5 text-white/40"
                    )}>
                      {platformIcons[platform] ? React.createElement(platformIcons[platform], { className: "w-5 h-5" }) : platform.charAt(0).toUpperCase()}
                      <AnimatePresence>
                        {isSelected && (
                           <motion.div
                             initial={{ scale: 0, opacity: 0 }}
                             animate={{ scale: 1, opacity: 1 }}
                             exit={{ scale: 0, opacity: 0 }}
                             className="absolute inset-0 bg-emerald-500 flex items-center justify-center"
                           >
                              <CheckCircle2 className="w-5 h-5 text-slate-950" />
                           </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                    <div className="text-center md:text-left flex-1 min-w-0">
                      <span className={cn(
                        "text-[10px] md:text-xs font-black uppercase tracking-widest truncate block",
                        isSelected ? "text-emerald-400" : "text-slate-400 group-hover:text-white"
                      )}>
                        {platform}
                      </span>
                    </div>
                    <div className={cn(
                      "w-1.5 h-1.5 rounded-full",
                      isSelected ? "bg-emerald-500 animate-pulse" : "bg-white/10"
                    )} />
                  </button>
                );
              })
            ) : (
              <div className="p-8 text-center bg-white/5 rounded-[24px] border !border-white/10">
                <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">Link Required</p>
              </div>
            )}
          </div>
          )}
        </div>
      </div>

      {/* ── EXECUTE DISPATCH — Centered below BOTH columns ── */}
      <div className="flex flex-col items-center gap-8 pt-4">
        <button 
          className={cn(
            "w-full max-w-xl py-6 rounded-[28px] font-black text-xs uppercase tracking-[0.4em] transition-all flex items-center justify-center gap-4 relative overflow-hidden",
            selectedApps.length > 0 && isApproved
              ? "bg-primary text-slate-950 shadow-[0_20px_50px_rgba(var(--primary-rgb),0.3)] scale-[1.02] hover:translate-y-[-2px] active:scale-95"
              : "bg-white/5 text-slate-500 cursor-not-allowed border border-white/5 opacity-50"
          )}
          disabled={selectedApps.length === 0 || !isApproved}
          onClick={() => {
            setActiveQueue(null);
            setIsApproved(false);
            setSelectedApps([]);
            setFeedback('');
          }}
        >
          <Sparkles className="w-4 h-4" />
          Execute Dispatch
          <ChevronRight className="w-4 h-4" />
        </button>

        {/* FOOTER - Now inside the big box */}
        <div className="flex flex-col items-center gap-3">
           <div className="flex items-center gap-3 px-4 py-2 rounded-full bg-slate-900 border !border-white/5">
              <div className={cn(
                "w-1.5 h-1.5 rounded-full",
                isApproved ? "bg-emerald-500 animate-pulse" : "bg-amber-500"
              )} />
              <span className="text-[8px] font-black text-slate-500 uppercase tracking-widest italic">
                {isApproved
                  ? 'Ready to Dispatch.'
                  : 'Awaiting Approval.'}
              </span>
           </div>
           <div className="flex items-center gap-1 opacity-20">
              {[1,2,3,4,5].map(i => (
                <div key={i} className="w-1 h-1 rounded-full bg-primary" />
              ))}
           </div>
        </div>
      </div>
    </div>
  );
}
