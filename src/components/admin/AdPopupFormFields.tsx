import { Upload, Loader2, ArrowUp, ArrowDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { uploadImage } from '../../lib/api'
import { cn } from '../../lib/utils'

const MAX_IMAGE_BYTES = 3 * 1024 * 1024
function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read the selected image.'))
    reader.onerror = () => reject(new Error('Could not read the selected image.'))
    reader.onabort = () => reject(new Error('Reading image was cancelled.'))
    reader.readAsDataURL(file)
  })
}

export function AdPopupFormFields({ formData, setFormData, imagePreview, setImagePreview, uploadLoading, setUploadLoading, fileInputRef }: any) {
  const [uploadError, setUploadError] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => { active.current?.abort() }, [])
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploadError('')
    if (!['image/jpeg', 'image/png'].includes(file.type)) { setUploadError('Choose a JPG or PNG image.'); return }
    if (file.size > MAX_IMAGE_BYTES) { setUploadError('Image is too large. Choose a JPG or PNG under 3 MB.'); return }
    const controller = new AbortController()
    active.current = controller
    setUploadLoading(true)
    try {
      const base64 = await readImage(file)
      if (controller.signal.aborted) return
      const result = await uploadImage(base64, 'ad-popups', { signal: controller.signal, timeout: 60000 })
      if (controller.signal.aborted) return
      if (!result.success || !result.response?.url) throw new Error(result.message || 'Image upload failed.')
      setFormData((previous: any) => ({ ...previous, image: result.response!.url }))
      setImagePreview(result.response.url)
    } catch (error: any) {
      if (controller.signal.aborted) return
      const status = error?.response?.status
      setUploadError(status === 413 ? 'Image too large for the server. Try a smaller image.' :
        status === 401 || status === 403 ? 'Session expired or upload not permitted. Sign in again.' :
        error?.code === 'ECONNABORTED' ? 'Upload timed out. Check your connection and try again.' :
        error?.response?.data?.message || error?.message || 'Image upload failed. Please try again.')
    } finally {
      if (active.current === controller && !controller.signal.aborted) {
        active.current = null
        setUploadLoading(false)
      }
    }
  }
  return (
    <>
      <div>
        <label className="block text-sm font-medium mb-2">Ad Image * — will show full-width in app popup (tall images become scrollable fullscreen)</label>
        <div onClick={() => !uploadLoading && fileInputRef.current?.click()} className={cn('relative border-2 border-dashed rounded-lg overflow-hidden cursor-pointer', imagePreview ? 'border-primary h-72' : 'border-border hover:border-primary/50 h-48')}>
          {uploadLoading ? <div className="absolute inset-0 flex items-center justify-center bg-background/80"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>
            : imagePreview ? <img src={imagePreview} alt="preview" className="w-full h-full object-contain bg-black/5" />
              : <div className="absolute inset-0 flex flex-col items-center justify-center text-muted-foreground"><Upload className="w-8 h-8 mb-2" /><p className="text-sm font-medium">Click to upload image</p><p className="text-xs">PNG, JPG up to 3 MB — any height supported</p></div>}
        </div>
        {uploadError && <p role="alert" className="text-sm text-destructive mt-2">{uploadError}</p>}
        <input ref={fileInputRef} type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
        {formData.image && !formData.image.startsWith('data:') && <p className="text-xs text-success mt-1">✓ Image uploaded to Cloudinary</p>}
      </div>
      <div>
        <label className="block text-sm font-medium mb-1">Title (internal)</label>
        <input type="text" value={formData.title} onChange={e => setFormData((p: any) => ({ ...p, title: e.target.value }))} placeholder="e.g. Diwali Offer — auto if empty" className="w-full px-4 py-2 bg-input border border-border rounded-lg text-sm" />
        <p className="text-xs text-muted-foreground mt-1">Only for admin list, not shown in app modal.</p>
      </div>
      <div>
        <label className="block text-sm font-medium mb-1">Ad Link (optional — tap image in app)</label>
        <select value={formData.linkType} onChange={e => setFormData((p: any) => ({ ...p, linkType: e.target.value as any, linkValue: e.target.value === 'none' ? '' : p.linkValue }))} className="w-full px-4 py-2 bg-input border border-border rounded-lg text-sm">
          <option value="none">None (just image, no tap action)</option><option value="url">URL (website / YouTube)</option><option value="product">Product</option><option value="category">Category</option>
        </select>
        {formData.linkType !== 'none' && <input type="text" value={formData.linkValue} onChange={e => setFormData((p: any) => ({ ...p, linkValue: e.target.value }))} placeholder={formData.linkType === 'url' ? 'https://...' : 'Product / Category name'} className="w-full mt-2 px-4 py-2 bg-input border rounded-lg text-sm" />}
      </div>
      <div>
        <label className="block text-sm font-medium mb-1">Display Position (order)</label>
        <div className="flex items-center gap-3">
          <input type="number" value={formData.order} onChange={e => setFormData((p: any) => ({ ...p, order: parseInt(e.target.value) || 0 }))} min={0} className="flex-1 px-4 py-2 bg-input border rounded-lg text-sm" />
          <div className="flex gap-1"><button type="button" onClick={() => setFormData((p: any) => ({ ...p, order: Math.max(0, p.order - 1) }))} className="p-2 bg-muted rounded-lg"><ArrowUp className="w-4 h-4" /></button><button type="button" onClick={() => setFormData((p: any) => ({ ...p, order: p.order + 1 }))} className="p-2 bg-muted rounded-lg"><ArrowDown className="w-4 h-4" /></button></div>
        </div>
        <p className="text-xs text-muted-foreground mt-1">Lower order shows first when fetching active ad.</p>
      </div>
    </>
  )
}
