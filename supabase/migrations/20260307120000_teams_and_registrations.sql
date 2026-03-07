-- Teams table (event_id matches mock event ids e.g. '1', '2')
CREATE TABLE public.teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  event_id TEXT NOT NULL,
  invite_code TEXT NOT NULL UNIQUE,
  max_members INT NOT NULL DEFAULT 4,
  creator_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Team members (participants in a team)
CREATE TABLE public.team_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  email TEXT NOT NULL,
  event_id TEXT NOT NULL,
  checked_in BOOLEAN NOT NULL DEFAULT false,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (team_id, user_id)
);

-- Event registrations (participants for an event, with or without team)
CREATE TABLE public.event_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  email TEXT NOT NULL,
  registered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (event_id, user_id)
);

-- Indexes for common queries
CREATE INDEX idx_teams_event_id ON public.teams(event_id);
CREATE INDEX idx_teams_invite_code ON public.teams(invite_code);
CREATE INDEX idx_team_members_team_id ON public.team_members(team_id);
CREATE INDEX idx_team_members_event_id ON public.team_members(event_id);
CREATE INDEX idx_event_registrations_event_id ON public.event_registrations(event_id);

-- RLS
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_registrations ENABLE ROW LEVEL SECURITY;

-- Teams: anyone can read; authenticated can insert; creator can update/delete
CREATE POLICY "Teams are viewable by everyone" ON public.teams FOR SELECT USING (true);
CREATE POLICY "Authenticated users can create teams" ON public.teams FOR INSERT WITH CHECK (auth.uid() = creator_id);
CREATE POLICY "Team creator can update team" ON public.teams FOR UPDATE USING (auth.uid() = creator_id);
CREATE POLICY "Team creator can delete team" ON public.teams FOR DELETE USING (auth.uid() = creator_id);

-- Team members: anyone can read; team members can be added by authenticated users
CREATE POLICY "Team members are viewable by everyone" ON public.team_members FOR SELECT USING (true);
CREATE POLICY "Authenticated users can join teams" ON public.team_members FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own team member row" ON public.team_members FOR UPDATE USING (auth.uid() = user_id);

-- Event registrations: anyone can read; authenticated can register themselves
CREATE POLICY "Event registrations are viewable by everyone" ON public.event_registrations FOR SELECT USING (true);
CREATE POLICY "Authenticated users can register for events" ON public.event_registrations FOR INSERT WITH CHECK (auth.uid() = user_id);
