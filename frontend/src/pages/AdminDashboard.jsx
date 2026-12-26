export default function AdminDashboard() {
  const mockCandidates = [
    { id: 1, name: 'Alice Smith', score: 85, status: 'PASSED' },
    { id: 2, name: 'Bob Jones', score: 40, status: 'FAILED' },
    { id: 3, name: 'Charlie Brown', score: 0, status: 'FLAGGED' },
  ];

  return (
    <div className="min-h-screen bg-background p-8">
      <div className="max-w-5xl mx-auto">
        <h1 className="text-3xl font-bold mb-8">Admin Dashboard</h1>
        
        <div className="bg-slate-800 rounded-xl shadow-lg border border-slate-700 overflow-hidden">
          <table className="w-full text-left">
            <thead className="bg-slate-700">
              <tr>
                <th className="p-4">Name</th>
                <th className="p-4">Score</th>
                <th className="p-4">Status</th>
                <th className="p-4">Action</th>
              </tr>
            </thead>
            <tbody>
              {mockCandidates.map(c => (
                <tr key={c.id} className="border-t border-slate-700">
                  <td className="p-4">{c.name}</td>
                  <td className="p-4">{c.score}%</td>
                  <td className="p-4">
                    <span className={`px-2 py-1 rounded text-xs font-bold ${
                      c.status === 'PASSED' ? 'bg-green-500/20 text-green-400' :
                      c.status === 'FAILED' ? 'bg-orange-500/20 text-orange-400' :
                      'bg-red-500/20 text-red-400'
                    }`}>
                      {c.status}
                    </span>
                  </td>
                  <td className="p-4">
                    <button className="text-accent hover:underline text-sm font-bold">View Report</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
