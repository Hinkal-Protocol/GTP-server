import { Router } from 'express';
import {
  createAdminPost,
  createAdminPreview,
  deleteAdminPost,
  getAdminPost,
  getBlogImage,
  getBlogPost,
  getBlogPreview,
  listAdminPosts,
  listBlogPosts,
  subscribeToBlog,
  updateAdminPost,
  uploadAdminImage,
} from '@/controllers/blog';
import { rejectUnlessAdmin } from '@/middlewares/requireAdmin';

const router = Router();

router.get('/blog/posts', listBlogPosts);
router.get('/blog/posts/:slug', getBlogPost);
router.get('/blog/images/:imageId', getBlogImage);
router.get('/blog/preview/:token', getBlogPreview);
router.post('/blog/subscribe', subscribeToBlog);
router.get('/admin/blog/posts', rejectUnlessAdmin, listAdminPosts);
router.post('/admin/blog/posts', rejectUnlessAdmin, createAdminPost);
router.get('/admin/blog/posts/:id', rejectUnlessAdmin, getAdminPost);
router.put('/admin/blog/posts/:id', rejectUnlessAdmin, updateAdminPost);
router.delete('/admin/blog/posts/:id', rejectUnlessAdmin, deleteAdminPost);
router.post('/admin/blog/posts/:id/preview', rejectUnlessAdmin, createAdminPreview);
router.post('/admin/blog/images', rejectUnlessAdmin, uploadAdminImage);

export default router;
