using System;
using System.Collections.Generic;
using System.IO;
using System.Threading;
using System.Threading.Tasks;

namespace Oyudent.Cad
{
    // Re-read precisely what would leave the app, after conversion to Float32
    // and scan coordinates. The CAD kernel separately tests self-intersections.
    internal static class MeshAudit
    {
        public const int MaxBytes = 84 + 50 * 1000000;

        struct Point : IEquatable<Point>
        {
            public readonly float X, Y, Z;
            public Point(byte[] bytes, int at)
            {
                X = BitConverter.ToSingle(bytes, at);
                Y = BitConverter.ToSingle(bytes, at + 4);
                Z = BitConverter.ToSingle(bytes, at + 8);
                if (float.IsInfinity(X) || float.IsInfinity(Y) || float.IsInfinity(Z) ||
                    float.IsNaN(X) || float.IsNaN(Y) || float.IsNaN(Z))
                    throw new InvalidDataException("The STL has invalid coordinates.");
            }
            public bool Equals(Point p) { return X == p.X && Y == p.Y && Z == p.Z; }
            public override bool Equals(object obj) { return obj is Point && Equals((Point)obj); }
            public override int GetHashCode()
            {
                unchecked { return (X.GetHashCode() * 7919 ^ Y.GetHashCode()) * 9973 ^ Z.GetHashCode(); }
            }
        }

        static long Key(int a, int b)
        {
            // Sorted low/high vertex IDs, with the direction stored in bit 0.
            return a < b ? ((long)a << 32) | ((long)b << 1)
                         : ((long)b << 32) | ((long)a << 1) | 1L;
        }

        static int Root(int[] parent, int i)
        {
            while (parent[i] != i) { parent[i] = parent[parent[i]]; i = parent[i]; }
            return i;
        }

        public static object Check(byte[] data)
        {
            if (data.Length < 284 || data.Length > MaxBytes)
                throw new InvalidDataException("Unexpected binary STL size.");
            int faces = BitConverter.ToInt32(data, 80);
            if (faces < 4 || faces > 1000000 || faces % 2 != 0 || data.Length != 84 + 50 * faces)
                throw new InvalidDataException("Invalid STL face count or record length.");

            // Weld by exact numeric equality, so +0 and -0 agree. No tolerance
            // that could accidentally turn a thin crack into a closed surface.
            var lookup = new Dictionary<Point,int>(faces / 2 + 2);
            var vertices = new List<Point>(faces / 2 + 2);
            var index = new int[faces * 3];
            for (int face = 0; face < faces; face++)
            {
                for (int corner = 0; corner < 3; corner++)
                {
                    Point p = new Point(data, 96 + 50 * face + 12 * corner);
                    int id;
                    if (!lookup.TryGetValue(p, out id))
                    {
                        id = vertices.Count;
                        if (id >= faces / 2 + 2)
                            throw new InvalidDataException("Too many vertices for a closed, connected STL.");
                        vertices.Add(p);
                        lookup.Add(p, id);
                    }
                    index[face * 3 + corner] = id;
                }
            }
            var keys = new long[index.Length];
            var owners = new int[index.Length];
            var parent = new int[faces];
            const int blockSize = 512;
            int blocks = (faces + blockSize - 1) / blockSize;
            var areas = new double[blocks];
            var volumes = new double[blocks];
            var workers = new HashSet<int>();
            var options = new ParallelOptions { MaxDegreeOfParallelism = Math.Min(Environment.ProcessorCount, 8) };
            Point origin = vertices[0];

            try
            {
                Parallel.For(0, blocks, options, block =>
                {
                    lock (workers) workers.Add(Thread.CurrentThread.ManagedThreadId);
                    double area = 0, volume6 = 0;
                    int limit = Math.Min((block+1) * blockSize, faces);
                    for (int face = block * blockSize; face < limit; face++)
                    {
                        int i = face * 3, a = index[i], b = index[i+1], c = index[i+2];
                        Point p = vertices[a], q = vertices[b], r = vertices[c];
                        double ux = (double)q.X-p.X, uy = (double)q.Y-p.Y, uz = (double)q.Z-p.Z;
                        double vx = (double)r.X-p.X, vy = (double)r.Y-p.Y, vz = (double)r.Z-p.Z;
                        double nx = uy*vz - uz*vy, ny = uz*vx - ux*vz, nz = ux*vy - uy*vx;
                        double twiceArea = Math.Sqrt(nx*nx + ny*ny + nz*nz);
                        Point normal = new Point(data, 84 + 50 * face);
                        if (!(twiceArea > 0) || !(nx*normal.X + ny*normal.Y + nz*normal.Z > 0))
                            throw new InvalidDataException("STL has a collapsed triangle or an inconsistent normal.");
                        area += 0.5 * twiceArea;
                        volume6 += nx*((double)p.X-origin.X) + ny*((double)p.Y-origin.Y) +
                                   nz*((double)p.Z-origin.Z);
                        keys[i] = Key(a,b); keys[i+1] = Key(b,c); keys[i+2] = Key(c,a);
                        owners[i] = owners[i+1] = owners[i+2] = parent[face] = face;
                    }
                    areas[block] = area;
                    volumes[block] = volume6 / 6;
                });
            }
            catch (AggregateException error) { throw error.Flatten().InnerExceptions[0]; }

            // Sorting makes duplicate or oppositely missing half-edges explicit.
            Array.Sort(keys, owners);
            int groups = faces;
            for (int i = 0; i < keys.Length; i += 2)
            {
                if ((keys[i] & 1L) != 0 || keys[i+1] != keys[i]+1)
                    throw new InvalidDataException("STL has an open, non-manifold or inconsistently wound edge.");
                int a = Root(parent, owners[i]), b = Root(parent, owners[i+1]);
                if (a != b) { parent[a] = b; groups--; }
            }
            if (groups != 1) throw new InvalidDataException("STL contains detached surfaces.");
            // Fixed reduction order gives the same result across processor counts.
            double totalArea = 0, totalVolume = 0;
            for (int i = 0; i < blocks; i++) { totalArea += areas[i]; totalVolume += volumes[i]; }
            if (!(totalVolume > 0)) throw new InvalidDataException("STL has missing or inverted volume.");
            return new { faces = faces, edges = keys.Length/2, area = totalArea,
                         volume = totalVolume, threads = workers.Count,
                         device = "CPU / " + workers.Count + (workers.Count == 1 ? " thread" : " threads") };
        }
    }
}
