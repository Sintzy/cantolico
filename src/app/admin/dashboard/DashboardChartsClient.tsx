'use client';

import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface DashboardChartsProps {
  submissionsByMonth: { month: string; count: number }[];
  newUsersByRole: { role: string; count: number }[];
  songsByMoment: { moment: string; count: number }[];
}

export default function DashboardCharts({ submissionsByMonth, newUsersByRole, songsByMoment }: DashboardChartsProps) {
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Submissões por Mês</CardTitle>
          <CardDescription>Evolução das submissões ao longo do tempo</CardDescription>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={250}>
            <LineChart data={submissionsByMonth}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="month" fontSize={12} />
              <YAxis fontSize={12} />
              <Tooltip />
              <Line type="monotone" dataKey="count" stroke="#8884d8" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Novos Utilizadores por Role (30 dias)</CardTitle>
          <CardDescription>Contagem de registos novos por papel nos últimos 30 dias</CardDescription>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={newUsersByRole}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="role" fontSize={12} />
              <YAxis fontSize={12} />
              <Tooltip />
              <Bar dataKey="count" fill="#8884d8" />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Músicas por Momento Litúrgico</CardTitle>
          <CardDescription>Distribuição das músicas por momento litúrgico</CardDescription>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={songsByMoment}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="moment" fontSize={12} />
              <YAxis fontSize={12} />
              <Tooltip />
              <Bar dataKey="count" fill="#82ca9d" />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </>
  );
}
