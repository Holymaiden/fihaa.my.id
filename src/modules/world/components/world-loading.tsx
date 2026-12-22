import { getWorldCopy } from '@/lib/content/world';

const WorldLoading = () => {
  return (
    <div
      className="flex h-full w-full items-center justify-center bg-black font-sora text-light/90"
      role="status"
    >
      {getWorldCopy().loading}
    </div>
  );
};

export default WorldLoading;
