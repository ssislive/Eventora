import { useState, useEffect } from "react";
import Navbar from "@/components/Navbar";
import { mockTeams, mockEvents, type Team, type Participant } from "@/data/mockData";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Users, Plus, Copy, UserPlus, Pencil } from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";

const generateInviteCode = () => {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let code = "";
  for (let i = 0; i < 2; i++) code += chars[Math.floor(Math.random() * 26)];
  code += "-" + new Date().getFullYear();
  return code;
};

const TeamsPage = () => {
  const { user } = useAuth();
  const [displayName, setDisplayName] = useState<string>("");
  const [teams, setTeams] = useState<Team[]>([]);
  const [teamsLoading, setTeamsLoading] = useState(true);
  const [teamName, setTeamName] = useState("");
  const [eventId, setEventId] = useState(mockEvents[0]?.id ?? "");
  const [joinCode, setJoinCode] = useState("");
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [joinDialogOpen, setJoinDialogOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [editName, setEditName] = useState("");

  const fetchTeams = async () => {
    setTeamsLoading(true);
    try {
      const { data: teamsRows, error: teamsErr } = await supabase
        .from("teams")
        .select("id, name, event_id, invite_code, max_members, creator_id");
      if (teamsErr || !teamsRows?.length) {
        setTeams(mockTeams);
        return;
      }
      const { data: membersRows, error: membersErr } = await supabase
        .from("team_members")
        .select("id, team_id, user_id, display_name, email, event_id, checked_in, joined_at");
      if (membersErr) {
        setTeams(mockTeams);
        return;
      }
      const membersByTeam = (membersRows || []).reduce<Record<string, Participant[]>>((acc, m) => {
        const p: Participant = {
          id: m.id,
          name: m.display_name,
          email: m.email,
          eventId: m.event_id,
          teamId: m.team_id,
          checkedIn: m.checked_in,
          registeredAt: m.joined_at.split("T")[0],
        };
        if (!acc[m.team_id]) acc[m.team_id] = [];
        acc[m.team_id].push(p);
        return acc;
      }, {});
      setTeams(
        teamsRows.map((t) => ({
          id: t.id,
          name: t.name,
          eventId: t.event_id,
          inviteCode: t.invite_code,
          maxMembers: t.max_members,
          creatorId: t.creator_id ?? undefined,
          members: membersByTeam[t.id] ?? [],
        }))
      );
    } catch {
      setTeams(mockTeams);
    } finally {
      setTeamsLoading(false);
    }
  };

  useEffect(() => {
    fetchTeams();
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    const fetchProfile = async () => {
      const { data } = await supabase.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle();
      setDisplayName(data?.display_name || user.email?.split("@")[0] || "User");
    };
    fetchProfile();
  }, [user?.id, user?.email]);

  const handleCreateTeam = async () => {
    if (!user) {
      toast.error("Please log in to create a team");
      return;
    }
    if (!teamName.trim()) {
      toast.error("Please enter a team name");
      return;
    }
    const inviteCode = generateInviteCode();
    const { data: teamRow, error: teamErr } = await supabase
      .from("teams")
      .insert({
        name: teamName.trim(),
        event_id: eventId,
        invite_code: inviteCode,
        max_members: 4,
        creator_id: user.id,
      })
      .select("id")
      .single();
    if (teamErr || !teamRow) {
      toast.error(teamErr?.message || "Failed to create team");
      return;
    }
    const { error: memberErr } = await supabase.from("team_members").insert({
      team_id: teamRow.id,
      user_id: user.id,
      display_name: displayName || user.email || "You",
      email: user.email || "",
      event_id: eventId,
    });
    if (memberErr) {
      toast.error("Team created but failed to add you as member.");
      await fetchTeams();
      setTeamName("");
      setCreateDialogOpen(false);
      return;
    }
    await fetchTeams();
    setTeamName("");
    setCreateDialogOpen(false);
    toast.success("Team created!", { description: `${teamName} has been created` });
  };

  const handleJoinTeam = async () => {
    if (!user) {
      toast.error("Please log in to join a team");
      return;
    }
    if (!joinCode.trim()) {
      toast.error("Please enter an invite code");
      return;
    }
    const { data: teamRow, error: findErr } = await supabase
      .from("teams")
      .select("id, name, event_id, max_members")
      .ilike("invite_code", joinCode.trim())
      .maybeSingle();
    if (findErr || !teamRow) {
      toast.error("Invalid invite code");
      return;
    }
    const { count } = await supabase
      .from("team_members")
      .select("id", { count: "exact", head: true })
      .eq("team_id", teamRow.id);
    if ((count ?? 0) >= teamRow.max_members) {
      toast.error("Team is full");
      setJoinCode("");
      return;
    }
    const { error: joinErr } = await supabase.from("team_members").insert({
      team_id: teamRow.id,
      user_id: user.id,
      display_name: displayName || user.email || "Guest",
      email: user.email || "",
      event_id: teamRow.event_id,
    });
    if (joinErr) {
      toast.error(joinErr.message || "Failed to join team");
      return;
    }
    await fetchTeams();
    setJoinCode("");
    setJoinDialogOpen(false);
    toast.success(`Joined ${teamRow.name}!`);
  };

  const handleSaveEdit = async () => {
    if (!editingTeam || !editName.trim()) return;
    const isDbTeam = editingTeam.id.length === 36 && editingTeam.id.includes("-");
    if (isDbTeam) {
      const { error } = await supabase
        .from("teams")
        .update({ name: editName.trim() })
        .eq("id", editingTeam.id);
      if (error) {
        toast.error(error.message);
        return;
      }
    } else {
      setTeams((prev) =>
        prev.map((t) => (t.id === editingTeam.id ? { ...t, name: editName.trim() } : t))
      );
    }
    setEditingTeam(null);
    setEditName("");
    toast.success("Team updated!");
    if (isDbTeam) await fetchTeams();
  };

  const handleCopyInvite = (code: string) => {
    navigator.clipboard.writeText(code);
    toast.info("Invite code copied!");
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="container mx-auto px-4 py-10">
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-8">
            <div>
              <h1 className="text-3xl font-bold">Teams</h1>
              <p className="text-muted-foreground text-sm mt-1">Create, join, and manage event teams</p>
            </div>
            <div className="flex gap-2">
              {/* Create Team */}
              <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
                <DialogTrigger asChild>
                  <Button className="gap-2 bg-primary text-primary-foreground">
                    <Plus className="w-4 h-4" /> Create Team
                  </Button>
                </DialogTrigger>
                <DialogContent className="bg-card border-border">
                  <DialogHeader>
                    <DialogTitle>Create a New Team</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4 mt-4">
                    <Input
                      placeholder="Team name"
                      value={teamName}
                      onChange={(e) => setTeamName(e.target.value)}
                      className="bg-secondary"
                    />
                    <Select value={eventId} onValueChange={setEventId}>
                      <SelectTrigger className="bg-secondary">
                        <SelectValue placeholder="Select event" />
                      </SelectTrigger>
                      <SelectContent>
                        {mockEvents.map((e) => (
                          <SelectItem key={e.id} value={e.id}>{e.title}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button onClick={handleCreateTeam} className="w-full bg-primary text-primary-foreground">
                      Create Team
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>

              {/* Join Team */}
              <Dialog open={joinDialogOpen} onOpenChange={setJoinDialogOpen}>
                <DialogTrigger asChild>
                  <Button variant="outline" className="gap-2">
                    <UserPlus className="w-4 h-4" /> Join Team
                  </Button>
                </DialogTrigger>
                <DialogContent className="bg-card border-border">
                  <DialogHeader>
                    <DialogTitle>Join a Team</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4 mt-4">
                    <Input
                      placeholder="Enter invite code (e.g., CC-2026)"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value)}
                      className="bg-secondary"
                    />
                    <Button onClick={handleJoinTeam} className="w-full bg-primary text-primary-foreground">
                      Join Team
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>

              {/* Edit Team */}
              <Dialog open={!!editingTeam} onOpenChange={(open) => !open && setEditingTeam(null)}>
                <DialogContent className="bg-card border-border">
                  <DialogHeader>
                    <DialogTitle>Edit Team</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4 mt-4">
                    <Input
                      placeholder="Team name"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="bg-secondary"
                    />
                    <Button onClick={handleSaveEdit} className="w-full bg-primary text-primary-foreground">
                      Save Changes
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            </div>
          </div>

          {/* Team Cards */}
          {teamsLoading ? (
            <div className="text-muted-foreground py-8">Loading teams…</div>
          ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {teams.map((team, i) => {
              const event = mockEvents.find((e) => e.id === team.eventId);
              return (
                <motion.div
                  key={team.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.1 }}
                >
                  <Card className="p-5 bg-card hover:border-primary/30 transition-colors">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="font-semibold text-lg">{team.name}</h3>
                      <div className="flex items-center gap-2">
                        {user && team.creatorId === user.id && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0"
                            onClick={() => {
                              setEditingTeam(team);
                              setEditName(team.name);
                            }}
                          >
                            <Pencil className="w-4 h-4" />
                          </Button>
                        )}
                        <Badge variant="outline" className="text-xs">
                          <Users className="w-3 h-3 mr-1" />
                          {team.members.length}/{team.maxMembers}
                        </Badge>
                      </div>
                    </div>
                    {event && (
                      <p className="text-xs text-primary mb-3">{event.title}</p>
                    )}
                    <div className="space-y-2 mb-4">
                      {team.members.map((m) => (
                        <div key={m.id} className="flex items-center gap-2 text-sm text-muted-foreground">
                          <div className="w-6 h-6 rounded-full bg-secondary flex items-center justify-center text-[10px] font-medium text-secondary-foreground">
                            {m.name[0]}
                          </div>
                          {m.name}
                        </div>
                      ))}
                      {team.members.length < team.maxMembers && (
                        <div className="flex items-center gap-2 text-sm text-muted-foreground/50">
                          <div className="w-6 h-6 rounded-full border border-dashed border-border flex items-center justify-center">
                            <Plus className="w-3 h-3" />
                          </div>
                          {team.maxMembers - team.members.length} spot{team.maxMembers - team.members.length > 1 ? 's' : ''} left
                        </div>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="gap-1 text-xs text-primary flex-1 justify-center border border-border/50"
                        onClick={() => handleCopyInvite(team.inviteCode)}
                      >
                        <Copy className="w-3 h-3" />
                        Copy Invite: {team.inviteCode}
                      </Button>
                    </div>
                  </Card>
                </motion.div>
              );
            })}
          </div>
          )}
        </motion.div>
      </div>
    </div>
  );
};

export default TeamsPage;
