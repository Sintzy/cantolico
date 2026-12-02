import { adminSupabase as supabase } from '@/lib/supabase-admin';

export async function createSecurityAlert(alertType: string, title: string, details: any, severity: number = 3) {
  try {
    // Inserir log primeiro
    const { data: logData, error: logError } = await supabase.from('logs').insert([{
      level: 'SECURITY',
      category: 'SECURITY',
      message: title,
      details,
      ip_address: details.ip
    }]).select().single();

    if (logError) {
      console.error('[SECURITY ALERT] Erro ao inserir log:', { code: logError.code });
      return;
    }

    if (logData) {
      // Atualizar o log inserido para marcar como alerta de segurança (tags)
      try {
        await supabase.from('logs').update({ tags: ['security'] }).eq('id', logData.id);
      } catch (updateError) {
        console.error('❌ [SECURITY ALERT] Erro ao marcar log com tag security:', updateError);
      }

      // Enviar email se severidade >= 3
      if (severity >= 3) {
        try {
          // Importar função de email dinamicamente para evitar dependências circulares
          const { sendSecurityAlert } = await import('@/lib/email');
          
          await sendSecurityAlert(
            alertType,
            severity,
            title,
            details
          );
        } catch (emailError) {
          console.error('❌ [SECURITY ALERT] Erro ao enviar email:', emailError);
        }
      }
    }
  } catch (error) {
    console.error('Erro ao criar alerta de segurança:', error);
  }
}
