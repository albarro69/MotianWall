import {
  Ban,
  FileUp,
  Heart,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ThumbsUp,
  UploadCloud,
  UserCircle
} from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { WALLPAPER_CATEGORIES, type WallpaperCategory, type WallpaperFileType } from "@shared/types";
import { Field } from "@renderer/components/Controls";
import { AuthenticatedImage } from "@renderer/components/community/AuthenticatedImage";
import {
  isCloudflareUploadConfigured,
  ALLOWED_WALLPAPER_UPLOAD_MIME_TYPES,
  MAX_WALLPAPER_UPLOAD_MB,
  MAX_WALLPAPER_UPLOAD_BYTES,
  isMotionWallUploadUrl,
  uploadWallpaperFile,
  wallpaperFileTypeFromMime
} from "@renderer/lib/cloudflareUpload";
import { formatCategory } from "@renderer/lib/format";
import {
  addFavorite,
  addLike,
  blockUser,
  createWallpaper,
  getApprovedWallpapers,
  getBlockedUserIds,
  getCurrentProfile,
  getCurrentUser,
  getFavoriteWallpaperIds,
  getLikeWallpaperIds,
  isSupabaseConfigured,
  removeFavorite,
  removeLike,
  reportWallpaper,
  signIn,
  signOut,
  signUp,
  toErrorMessage,
  unblockUser,
  ensureCurrentProfile,
  upsertProfile,
  type OnlineProfile,
  type OnlineWallpaper
} from "@renderer/lib/supabase";

type AuthMode = "signIn" | "signUp";

interface PublishForm {
  title: string;
  category: WallpaperCategory;
  description: string;
  fileUrl: string;
  thumbnailUrl: string;
  fileType: WallpaperFileType;
}

const emptyPublishForm: PublishForm = {
  title: "",
  category: "abstracto",
  description: "",
  fileUrl: "",
  thumbnailUrl: "",
  fileType: "image"
};

export function CommunityPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<OnlineProfile | null>(null);
  const [profileForm, setProfileForm] = useState({ username: "", displayName: "" });
  const [wallpapers, setWallpapers] = useState<OnlineWallpaper[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
  const [likeIds, setLikeIds] = useState<Set<string>>(new Set());
  const [blockedIds, setBlockedIds] = useState<Set<string>>(new Set());
  const [authMode, setAuthMode] = useState<AuthMode>("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [publishForm, setPublishForm] = useState<PublishForm>(emptyPublishForm);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const visibleWallpapers = useMemo(() => {
    return wallpapers.filter((wallpaper) => !blockedIds.has(wallpaper.user_id));
  }, [blockedIds, wallpapers]);

  const loadCommunity = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setMessage("Supabase no esta configurado. Revisa el archivo .env.");
      return;
    }

    setBusy(true);
    try {
      const currentUser = await getCurrentUser();
      const onlineWallpapers = await getApprovedWallpapers();

      setUser(currentUser);
      setWallpapers(onlineWallpapers);

      if (currentUser) {
        const [favorites, likes, blocked, currentProfile] = await Promise.all([
          getFavoriteWallpaperIds(),
          getLikeWallpaperIds(),
          getBlockedUserIds(),
          getCurrentProfile().catch(() => null)
        ]);

        setFavoriteIds(new Set(favorites));
        setLikeIds(new Set(likes));
        setBlockedIds(new Set(blocked));
        setProfile(currentProfile);
        setProfileForm({
          username: currentProfile?.username ?? "",
          displayName: currentProfile?.display_name ?? ""
        });
      } else {
        setFavoriteIds(new Set());
        setLikeIds(new Set());
        setBlockedIds(new Set());
        setProfile(null);
        setProfileForm({ username: "", displayName: "" });
      }
    } catch (error) {
      setMessage(toErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void loadCommunity();
  }, [loadCommunity]);

  async function handleAuthSubmit() {
    setBusy(true);
    setMessage(null);
    try {
      if (authMode === "signUp") {
        await signUp(email.trim(), password);
        await ensureCurrentProfile({
          username: email.trim().split("@")[0],
          displayName: email.trim().split("@")[0]
        }).catch(() => null);
        setMessage("Cuenta creada. Si Supabase pide confirmacion, revisa el correo.");
      } else {
        await signIn(email.trim(), password);
        await ensureCurrentProfile({
          username: email.trim().split("@")[0],
          displayName: email.trim().split("@")[0]
        });
        setMessage("Sesion iniciada.");
      }

      setPassword("");
      await loadCommunity();
    } catch (error) {
      setMessage(toErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    setBusy(true);
    setMessage(null);
    try {
      await signOut();
      setUser(null);
      setProfile(null);
      setProfileForm({ username: "", displayName: "" });
      setFavoriteIds(new Set());
      setLikeIds(new Set());
      setBlockedIds(new Set());
      setMessage("Sesion cerrada.");
    } catch (error) {
      setMessage(toErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function handlePublish() {
    if (!publishForm.title.trim()) {
      setMessage("Pon un titulo antes de publicar.");
      return;
    }

    if (!selectedFile && !publishForm.fileUrl.trim()) {
      setMessage("Elige un archivo del PC o pega una URL de archivo.");
      return;
    }

    if (selectedFile && !isCloudflareUploadConfigured) {
      setMessage("Falta VITE_MOTIONWALL_UPLOAD_URL en .env para subir a Cloudflare R2.");
      return;
    }

    if (selectedFile && selectedFile.size > MAX_WALLPAPER_UPLOAD_BYTES) {
      setMessage(`Archivo demasiado grande. Maximo ${MAX_WALLPAPER_UPLOAD_MB} MB.`);
      return;
    }

    if (selectedFile && !ALLOWED_WALLPAPER_UPLOAD_MIME_TYPES.has(selectedFile.type)) {
      setMessage("Formato no permitido. De momento solo JPG, PNG, WebP y GIF.");
      return;
    }

    setBusy(true);
    setMessage(null);
    try {
      const uploaded = selectedFile ? await uploadWallpaperFile(selectedFile) : null;
      const fileUrl = uploaded?.url || publishForm.fileUrl;
      const mimeType = uploaded?.contentType || undefined;
      const fileType = uploaded
        ? wallpaperFileTypeFromMime(uploaded.contentType)
        : publishForm.fileType;

      await createWallpaper({
        title: publishForm.title,
        category: publishForm.category,
        description: publishForm.description,
        fileUrl,
        thumbnailUrl: publishForm.thumbnailUrl || (fileType === "image" || fileType === "gif" ? fileUrl : undefined),
        fileType,
        mimeType,
        status: "pending"
      });
      setPublishForm(emptyPublishForm);
      setSelectedFile(null);
      setMessage(uploaded ? "Archivo subido a R2 y wallpaper enviado a moderacion." : "Wallpaper enviado a moderacion.");
      await loadCommunity();
    } catch (error) {
      setMessage(toErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function handleFileChange(file: File | null) {
    if (file && file.size > MAX_WALLPAPER_UPLOAD_BYTES) {
      setSelectedFile(null);
      setMessage(`Archivo demasiado grande. Maximo ${MAX_WALLPAPER_UPLOAD_MB} MB.`);
      return;
    }

    if (file && !ALLOWED_WALLPAPER_UPLOAD_MIME_TYPES.has(file.type)) {
      setSelectedFile(null);
      setMessage("Formato no permitido. De momento solo JPG, PNG, WebP y GIF.");
      return;
    }

    setSelectedFile(file);
  }

  async function handleSaveProfile() {
    setBusy(true);
    setMessage(null);
    try {
      const saved = await upsertProfile({
        username: profileForm.username,
        displayName: profileForm.displayName
      });
      setProfile(saved);
      setMessage("Perfil guardado.");
    } catch (error) {
      setMessage(toErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function toggleFavorite(wallpaperId: string) {
    try {
      if (favoriteIds.has(wallpaperId)) {
        await removeFavorite(wallpaperId);
        setFavoriteIds((current) => withoutId(current, wallpaperId));
      } else {
        await addFavorite(wallpaperId);
        setFavoriteIds((current) => withId(current, wallpaperId));
      }
    } catch (error) {
      setMessage(toErrorMessage(error));
    }
  }

  async function toggleLike(wallpaperId: string) {
    try {
      if (likeIds.has(wallpaperId)) {
        await removeLike(wallpaperId);
        setLikeIds((current) => withoutId(current, wallpaperId));
      } else {
        await addLike(wallpaperId);
        setLikeIds((current) => withId(current, wallpaperId));
      }
    } catch (error) {
      setMessage(toErrorMessage(error));
    }
  }

  async function handleReport(wallpaperId: string) {
    try {
      await reportWallpaper(wallpaperId, "other", "Reporte enviado desde MotionWall.");
      setMessage("Reporte enviado a moderacion.");
    } catch (error) {
      setMessage(toErrorMessage(error));
    }
  }

  async function handleBlock(wallpaper: OnlineWallpaper) {
    try {
      await blockUser(wallpaper.user_id);
      setBlockedIds((current) => withId(current, wallpaper.user_id));
      setMessage("Usuario bloqueado.");
    } catch (error) {
      setMessage(toErrorMessage(error));
    }
  }

  async function handleUnblock(userId: string) {
    try {
      await unblockUser(userId);
      setBlockedIds((current) => withoutId(current, userId));
      setMessage("Usuario desbloqueado.");
    } catch (error) {
      setMessage(toErrorMessage(error));
    }
  }

  return (
    <section className="panel-page community-page">
      <div className="section-heading community-heading">
        <div>
          <span className="eyebrow">Supabase online</span>
          <h2>Comunidad</h2>
        </div>
        <button className="secondary-button" disabled={busy} onClick={() => void loadCommunity()}>
          {busy ? <Loader2 size={16} className="spin" /> : <RefreshCw size={16} />}
          Actualizar
        </button>
      </div>

      {message && (
        <button className="toast community-toast" onClick={() => setMessage(null)}>
          {message}
        </button>
      )}

      <div className="community-layout">
        <div className="settings-panel community-auth-panel">
          <div className="community-panel-title">
            <UserCircle size={18} />
            <h3>Cuenta</h3>
          </div>

          {user ? (
            <>
              <p>{user.email}</p>
              <Field label="Nombre visible">
                <input
                  value={profileForm.displayName}
                  onChange={(event) => setProfileForm({ ...profileForm, displayName: event.target.value })}
                  placeholder="Tu nombre publico"
                />
              </Field>
              <Field label="Usuario">
                <input
                  value={profileForm.username}
                  onChange={(event) => setProfileForm({ ...profileForm, username: event.target.value })}
                  placeholder="usuario"
                />
              </Field>
              <button className="primary-button" disabled={busy} onClick={() => void handleSaveProfile()}>
                Guardar perfil
              </button>
              {profile && <p>Perfil conectado: {profile.display_name || profile.username || profile.id.slice(0, 8)}</p>}
              <button className="secondary-button" disabled={busy} onClick={() => void handleSignOut()}>
                <LogOut size={16} />
                Cerrar sesion
              </button>
            </>
          ) : (
            <>
              <div className="segmented">
                <button className={authMode === "signIn" ? "active" : ""} onClick={() => setAuthMode("signIn")}>
                  Entrar
                </button>
                <button className={authMode === "signUp" ? "active" : ""} onClick={() => setAuthMode("signUp")}>
                  Crear cuenta
                </button>
              </div>
              <Field label="Email">
                <input value={email} onChange={(event) => setEmail(event.target.value)} placeholder="tu@email.com" />
              </Field>
              <Field label="Password">
                <input
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Minimo 6 caracteres"
                  type="password"
                />
              </Field>
              <button className="primary-button" disabled={busy || !email || !password} onClick={() => void handleAuthSubmit()}>
                {authMode === "signUp" ? "Crear cuenta" : "Entrar"}
              </button>
            </>
          )}
        </div>

        <div className="settings-panel community-publish-panel">
          <div className="community-panel-title">
            <UploadCloud size={18} />
            <h3>Subir wallpaper</h3>
          </div>
          <p>Sube a R2 con limites de seguridad: maximo {MAX_WALLPAPER_UPLOAD_MB} MB por archivo, 10 subidas/dia y 500 MB por usuario.</p>
          <Field label="Archivo del PC">
            <div className="file-upload-box">
              <input
                ref={fileInputRef}
                className="file-input-hidden"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(event) => handleFileChange(event.target.files?.[0] ?? null)}
              />
              <button className="secondary-button file-picker-button" onClick={() => fileInputRef.current?.click()}>
                <FileUp size={17} />
                Elegir archivo
              </button>
              <span>{selectedFile ? selectedFile.name : "JPG, PNG, WebP o GIF"}</span>
            </div>
          </Field>
          {selectedFile && (
            <p>{selectedFile.name} · {Math.round(selectedFile.size / 1024 / 1024 * 10) / 10} MB</p>
          )}
          <Field label="Titulo">
            <input
              value={publishForm.title}
              onChange={(event) => setPublishForm({ ...publishForm, title: event.target.value })}
              placeholder="Nombre visible"
            />
          </Field>
          <Field label="Categoria">
            <select
              value={publishForm.category}
              onChange={(event) => setPublishForm({ ...publishForm, category: event.target.value as WallpaperCategory })}
            >
              {WALLPAPER_CATEGORIES.map((item) => (
                <option key={item} value={item}>{formatCategory(item)}</option>
              ))}
            </select>
          </Field>
          <Field label="URL del archivo">
            <input
              value={publishForm.fileUrl}
              onChange={(event) => setPublishForm({ ...publishForm, fileUrl: event.target.value })}
              placeholder="Opcional si eliges archivo"
            />
          </Field>
          <Field label="Miniatura">
            <input
              value={publishForm.thumbnailUrl}
              onChange={(event) => setPublishForm({ ...publishForm, thumbnailUrl: event.target.value })}
              placeholder="https://..."
            />
          </Field>
          <Field label="Tipo">
            <select
              value={publishForm.fileType}
              onChange={(event) => setPublishForm({ ...publishForm, fileType: event.target.value as WallpaperFileType })}
            >
              <option value="image">Imagen</option>
              <option value="gif">GIF</option>
              <option value="video">Video</option>
              <option value="web">HTML/Web</option>
            </select>
          </Field>
          <button className="primary-button" disabled={busy || !user} onClick={() => void handlePublish()}>
            Enviar a moderacion
          </button>
        </div>

        <div className="community-online-panel">
          <div className="community-panel-title">
            <h3>Biblioteca online</h3>
            <span>{visibleWallpapers.length} fondos</span>
          </div>

          {visibleWallpapers.length > 0 ? (
            <div className="community-wallpaper-grid">
              {visibleWallpapers.map((wallpaper) => (
                <OnlineWallpaperCard
                  key={wallpaper.id}
                  wallpaper={wallpaper}
                  favorite={favoriteIds.has(wallpaper.id)}
                  liked={likeIds.has(wallpaper.id)}
                  disabled={!user}
                  ownWallpaper={user?.id === wallpaper.user_id}
                  onFavorite={() => void toggleFavorite(wallpaper.id)}
                  onLike={() => void toggleLike(wallpaper.id)}
                  onReport={() => void handleReport(wallpaper.id)}
                  onBlock={() => void handleBlock(wallpaper)}
                />
              ))}
            </div>
          ) : (
            <div className="empty-state community-empty">
              <span>No hay wallpapers aprobados todavia.</span>
            </div>
          )}
        </div>

        {blockedIds.size > 0 && (
          <div className="settings-panel community-blocks-panel">
            <div className="community-panel-title">
              <Ban size={18} />
              <h3>Usuarios bloqueados</h3>
            </div>
            {[...blockedIds].map((blockedUserId) => (
              <button key={blockedUserId} className="secondary-button" onClick={() => void handleUnblock(blockedUserId)}>
                Desbloquear {blockedUserId.slice(0, 8)}
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function OnlineWallpaperCard({
  wallpaper,
  favorite,
  liked,
  disabled,
  ownWallpaper,
  onFavorite,
  onLike,
  onReport,
  onBlock
}: {
  wallpaper: OnlineWallpaper;
  favorite: boolean;
  liked: boolean;
  disabled: boolean;
  ownWallpaper: boolean;
  onFavorite: () => void;
  onLike: () => void;
  onReport: () => void;
  onBlock: () => void;
}) {
  const profile = wallpaper.profiles as OnlineProfile | null | undefined;
  const author = profile?.display_name || profile?.username || `Usuario ${wallpaper.user_id.slice(0, 8)}`;
  const previewUrl = wallpaper.thumbnail_url || wallpaper.file_url || "";

  return (
    <article className="community-wallpaper-card">
      <div className="community-thumb">
        {previewUrl ? (
          isMotionWallUploadUrl(previewUrl) ? <AuthenticatedImage src={previewUrl} /> : <img src={previewUrl} alt="" />
        ) : (
          <span>MW</span>
        )}
      </div>
      <div className="community-card-body">
        <h3>{wallpaper.title}</h3>
        <p>{formatCategoryLabel(wallpaper.category)} · {author}</p>
      </div>
      <div className="community-card-actions">
        <button className={favorite ? "icon-button favorite" : "icon-button"} disabled={disabled} onClick={onFavorite} title="Favorito">
          <Heart size={16} />
        </button>
        <button className={liked ? "icon-button favorite" : "icon-button"} disabled={disabled} onClick={onLike} title="Like">
          <ThumbsUp size={16} />
        </button>
        <button className="icon-button" disabled={disabled} onClick={onReport} title="Reportar">
          <ShieldAlert size={16} />
        </button>
        <button className="icon-button danger" disabled={disabled || ownWallpaper} onClick={onBlock} title="Bloquear usuario">
          <Ban size={16} />
        </button>
      </div>
    </article>
  );
}

function formatCategoryLabel(category: OnlineWallpaper["category"]) {
  if (!category) {
    return "Sin categoria";
  }

  if ((WALLPAPER_CATEGORIES as readonly string[]).includes(category)) {
    return formatCategory(category as WallpaperCategory);
  }

  return category;
}

function withId(ids: Set<string>, id: string) {
  const next = new Set(ids);
  next.add(id);
  return next;
}

function withoutId(ids: Set<string>, id: string) {
  const next = new Set(ids);
  next.delete(id);
  return next;
}
