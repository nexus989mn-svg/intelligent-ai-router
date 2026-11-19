CREATE TABLE public.mesh3d_models (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  name text NOT NULL,
  textured boolean NOT NULL DEFAULT false,
  engine text,
  faces integer,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  model_path text NOT NULL,
  file_name text NOT NULL,
  image_path text,
  parent_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mesh3d_models TO authenticated;
GRANT ALL ON public.mesh3d_models TO service_role;
ALTER TABLE public.mesh3d_models ENABLE ROW LEVEL SECURITY;
CREATE POLICY "mesh3d_admin_all" ON public.mesh3d_models FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE INDEX mesh3d_models_created_idx ON public.mesh3d_models (created_at DESC);
CREATE POLICY "mesh3d_admin_read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'mesh3d' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "mesh3d_admin_delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'mesh3d' AND public.has_role(auth.uid(), 'admin'));