'use client';

import { useEffect, useState } from 'react';
import EditMassModal from '@/components/EditMassModal';
import ExportOptionsModal from '@/components/ExportOptionsModal';
import { PerformanceButtons } from '@/components/music/PerformanceMode';
import { useSession } from '@/hooks/useClerkSession';
import { trackEvent } from '@/lib/umami';
import { LITURGICAL_MOMENT_LABELS, LITURGICAL_MOMENTS, LiturgicalMoment, MassItem, normalizeHiddenMoments, songMomentFor } from '@/types/mass';
import { SongPickerDialog } from '@/components/SongPickerDialog';
import { MassHeader } from './MassHeader';
import { MomentSection } from './MomentSection';
import { ToneDialog } from './ToneDialog';
import { InitialMass, useMassPage } from './useMassPage';

export default function MassPageClient({ initialMass }: { initialMass: InitialMass }) {
  const { data: session } = useSession();
  const page = useMassPage(initialMass);
  const { mass } = page;
  const [showAddSong, setShowAddSong] = useState(false);
  const [selectedMoment, setSelectedMoment] = useState<LiturgicalMoment | null>(null);
  const [toneItem, setToneItem] = useState<MassItem | null>(null);
  const [showEdit, setShowEdit] = useState(false);
  const [showExport, setShowExport] = useState(false);

  const isOwner = mass.isOwner || session?.user?.id === mass.userId;
  const isAdmin = session?.user?.role === 'ADMIN';
  const canEdit = isOwner || isAdmin || !!mass.canEdit;
  const hiddenMoments = new Set(normalizeHiddenMoments(mass.hiddenMoments));

  useEffect(() => {
    trackEvent('mass_page_view', { massId: initialMass.id });
  }, [initialMass.id]);

  // In the order the Mass is sung, as listed below.
  const performance = LITURGICAL_MOMENTS.flatMap(moment => (mass.items || []).filter(item => item.moment === moment).map(item => ({
    id: item.id,
    songId: item.songId,
    title: item.song?.title || 'Música desconhecida',
    source: item.song?.currentVersion?.sourceText || '',
    section: LITURGICAL_MOMENT_LABELS[moment],
    note: item.note,
    transpose: item.transpose || 0,
    youtubeLink: item.song?.currentVersion?.youtubeLink,
    spotifyLink: item.song?.currentVersion?.spotifyLink,
  })));

  const openAddSong = (moment: LiturgicalMoment) => {
    setSelectedMoment(moment);
    setShowAddSong(true);
  };

  const addSong = async (songId: string) => {
    if (selectedMoment && (await page.addSong(songId, selectedMoment))) setShowAddSong(false);
  };

  const saveTone = async (itemId: string, transpose: number) => {
    if (await page.saveTone(itemId, transpose)) setToneItem(null);
  };

  return (
    <div className="min-h-screen bg-white">
      <MassHeader
        mass={mass}
        perform={<PerformanceButtons title={mass.name} songs={performance} onSaveTranspose={canEdit ? page.saveTone : undefined} massId={canEdit ? mass.id : undefined} />}
        canEdit={canEdit}
        canDelete={isOwner || isAdmin}
        deleting={page.isDeleting}
        onExport={() => setShowExport(true)}
        onEdit={() => setShowEdit(true)}
        onDuplicate={page.duplicateMass}
        onDelete={page.deleteMass}
      />

      <div className="mx-auto max-w-screen-xl space-y-2 px-5 py-8">
        {LITURGICAL_MOMENTS.map(moment => {
          const items = (mass.items || []).filter(item => item.moment === moment);
          if (items.length === 0 && (!canEdit || hiddenMoments.has(moment))) return null;
          return (
            <MomentSection
              key={moment}
              moment={moment}
              items={items}
              massId={mass.id}
              canEdit={canEdit}
              onAdd={() => openAddSong(moment)}
              onChangeTone={setToneItem}
              onRemove={page.removeItem}
            />
          );
        })}
      </div>

      <SongPickerDialog
        open={showAddSong}
        title={`Adicionar a ${selectedMoment ? LITURGICAL_MOMENT_LABELS[selectedMoment] : 'missa'}`}
        moment={selectedMoment && songMomentFor(selectedMoment)}
        added={new Set((mass.items || []).filter(item => item.moment === selectedMoment).map(item => item.songId))}
        addingSongId={page.addingSongId}
        onClose={() => setShowAddSong(false)}
        onSelect={addSong}
      />
      <ToneDialog item={toneItem} saving={page.isSavingTone} onClose={() => setToneItem(null)} onSave={saveTone} />
      <ExportOptionsModal open={showExport} onClose={() => setShowExport(false)} massId={mass.id} />
      <EditMassModal mass={mass} isOpen={showEdit} onClose={() => setShowEdit(false)} onUpdate={page.updateMass} onDelete={page.leave} />
    </div>
  );
}
